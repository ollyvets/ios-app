import { createClient } from "https://esm.sh/@supabase/supabase-js@2.103.0";
import { corsHeaders, getAllowedOrigin } from "../_shared/cors.ts";

const FASHN_API_KEY = Deno.env.get("FASHN_API_KEY")!;
const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SUPABASE_ANON_KEY = Deno.env.get("SUPABASE_ANON_KEY")!;
const SUPABASE_SERVICE_ROLE_KEY = Deno.env.get("SERVICE_ROLE_KEY")!;
const MAX_CONCURRENT = 5;
const POLL_INTERVAL_MS = 3000;
const MAX_POLL_ITERATIONS = 40; // 120s total
const SIGNED_URL_EXPIRY = 600; // 10 min — enough for FASHN to download

interface RequestBody {
  salon_id: string | null;
  bride_photo_path: string;
  dress_ids: string[];
  demo_pin: string | null;
}

Deno.serve(async (req) => {
  const origin = getAllowedOrigin(req);

  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders(origin) });
  }

  try {
    // 1. Parse body
    const body: RequestBody = await req.json();
    const { salon_id, bride_photo_path, dress_ids, demo_pin } = body;

    if (!bride_photo_path || !dress_ids?.length) {
      return json({ error: "Missing bride_photo_path or dress_ids" }, 400, origin);
    }
    if (dress_ids.length > 10) {
      return json({ error: "Max 10 dresses per fitting" }, 400, origin);
    }

    // 2. Auth: salon session or demo PIN
    const serviceClient = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY);
    let salonId: string;

    if (demo_pin) {
      // Demo PIN flow — validate PIN and reserve credits
      const { data: pinRow, error: pinError } = await serviceClient
        .from("demo_pins")
        .select("id, credits_total, credits_used, expires_at")
        .eq("pin_code", demo_pin)
        .single();

      if (pinError || !pinRow) {
        return json({ error: "Invalid demo PIN" }, 403, origin);
      }
      if (new Date(pinRow.expires_at) < new Date()) {
        return json({ error: "Demo PIN expired" }, 403, origin);
      }
      const demoRemaining = pinRow.credits_total - pinRow.credits_used;
      if (demoRemaining < dress_ids.length) {
        return json({ error: "Demo credits exhausted" }, 402, origin);
      }

      // Reserve demo credits
      await serviceClient
        .from("demo_pins")
        .update({ credits_used: pinRow.credits_used + dress_ids.length })
        .eq("id", pinRow.id);

      salonId = pinRow.id; // use pin ID as virtual salon_id
    } else if (salon_id) {
      // Authenticated salon — verify via JWT
      const authHeader = req.headers.get("Authorization");
      if (!authHeader?.startsWith("Bearer ")) {
        return json({ error: "Missing auth token" }, 401, origin);
      }
      const jwt = authHeader.slice(7);
      const userClient = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
        global: { headers: { Authorization: `Bearer ${jwt}` } },
      });

      const { data: { user }, error: userError } = await userClient.auth.getUser();
      if (userError || !user || user.id !== salon_id) {
        return json({ error: "Unauthorized salon" }, 403, origin);
      }

      // Check credits via tryons_limit/tryons_used
      const { data: profile, error: profileError } = await serviceClient
        .from("salon_profiles")
        .select("tryons_limit, tryons_used")
        .eq("id", salon_id)
        .single();

      if (profileError || !profile) {
        return json({ error: "Salon profile not found" }, 404, origin);
      }

      const remaining = profile.tryons_limit - profile.tryons_used;
      if (remaining < dress_ids.length) {
        return json({ error: "Insufficient try-ons" }, 402, origin);
      }

      // Reserve credits by incrementing tryons_used
      await serviceClient
        .from("salon_profiles")
        .update({ tryons_used: profile.tryons_used + dress_ids.length })
        .eq("id", salon_id);

      salonId = salon_id;
    } else {
      return json({ error: "No salon_id or demo_pin" }, 400, origin);
    }

    // 3. Create fitting record
    const { data: fitting, error: fittingError } = await serviceClient
      .from("fittings")
      .insert({ salon_id: salonId, bride_photo_path, status: "processing" })
      .select("id")
      .single();

    if (fittingError || !fitting) {
      return json({ error: "Failed to create fitting" }, 500, origin);
    }

    const fittingId = fitting.id;

    // 4. Create fitting_images records
    const imageRecords = dress_ids.map((dressId) => ({
      fitting_id: fittingId,
      dress_id: dressId,
      status: "processing" as const,
    }));

    const { data: images, error: imgError } = await serviceClient
      .from("fitting_images")
      .insert(imageRecords)
      .select("id, dress_id");

    if (imgError || !images) {
      return json({ error: "Failed to create fitting images" }, 500, origin);
    }

    // 5. Get signed URLs for dress images (private buckets)
    const { data: dressRows } = await serviceClient
      .from("dresses")
      .select("id, image_path")
      .in("id", dress_ids);

    const dressUrlMap = new Map<string, string>();
    for (const d of dressRows || []) {
      const { data: signedData } = await serviceClient.storage
        .from("dresses")
        .createSignedUrl(d.image_path, SIGNED_URL_EXPIRY);
      if (signedData?.signedUrl) dressUrlMap.set(d.id, signedData.signedUrl);
    }

    // Get signed URL for bride photo
    const { data: brideSignedData } = await serviceClient.storage
      .from("bride-photos")
      .createSignedUrl(bride_photo_path, SIGNED_URL_EXPIRY);
    const bridePhotoUrl = brideSignedData?.signedUrl;

    if (!bridePhotoUrl) {
      return json({ error: "Failed to get bride photo URL" }, 500, origin);
    }

    // 6. Process FASHN jobs in waves
    let completed = 0;
    let failed = 0;

    const processImage = async (img: { id: string; dress_id: string }) => {
      const garmentUrl = dressUrlMap.get(img.dress_id);
      if (!garmentUrl) {
        await serviceClient
          .from("fitting_images")
          .update({ status: "failed" })
          .eq("id", img.id);
        return false;
      }

      try {
        const runResp = await fetch("https://api.fashn.ai/v1/run", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${FASHN_API_KEY}`,
          },
          body: JSON.stringify({
            model_name: "tryon-max",
            inputs: {
              model_image: bridePhotoUrl,
              product_image: garmentUrl,
              resolution: "1k",
              generation_mode: "balanced",
              output_format: "png",
            },
          }),
        });

        const runData = await runResp.json();
        if (!runData.id) throw new Error("No job ID from FASHN");

        // Poll for completion
        let resultUrl: string | null = null;
        for (let i = 0; i < MAX_POLL_ITERATIONS; i++) {
          await sleep(POLL_INTERVAL_MS);

          const statusResp = await fetch(
            `https://api.fashn.ai/v1/status/${runData.id}`,
            { headers: { Authorization: `Bearer ${FASHN_API_KEY}` } }
          );

          if (statusResp.status === 429) {
            await sleep(5000);
            continue;
          }

          const statusData = await statusResp.json();
          if (statusData.status === "completed" && statusData.output?.[0]) {
            resultUrl = statusData.output[0];
            break;
          }
          if (statusData.status === "failed") {
            throw new Error("FASHN generation failed");
          }
        }

        if (!resultUrl) throw new Error("FASHN polling timeout");

        // Download and upload result
        const imageResp = await fetch(resultUrl);
        const imageBuffer = await imageResp.arrayBuffer();
        const storagePath = `${salonId}/${fittingId}/${img.dress_id}-${crypto.randomUUID()}.png`;

        await serviceClient.storage
          .from("fitting-results")
          .upload(storagePath, imageBuffer, { contentType: "image/png" });

        await serviceClient
          .from("fitting_images")
          .update({ status: "completed", generated_image_path: storagePath })
          .eq("id", img.id);

        return true;
      } catch (err) {
        console.error(`FASHN error for dress ${img.dress_id}:`, err);
        await serviceClient
          .from("fitting_images")
          .update({ status: "failed" })
          .eq("id", img.id);
        return false;
      }
    };

    // Run in waves of MAX_CONCURRENT
    for (let i = 0; i < images.length; i += MAX_CONCURRENT) {
      const wave = images.slice(i, i + MAX_CONCURRENT);
      const results = await Promise.all(wave.map(processImage));
      for (const ok of results) {
        if (ok) completed++;
        else failed++;
      }
    }

    // 7. Update fitting status
    let fittingStatus: string;
    if (completed === 0) fittingStatus = "failed";
    else if (failed > 0) fittingStatus = "partial_failed";
    else fittingStatus = "completed";

    await serviceClient
      .from("fittings")
      .update({ status: fittingStatus })
      .eq("id", fittingId);

    // 8. Refund failed credits
    if (failed > 0) {
      if (demo_pin) {
        // Refund demo credits
        const { data: pinRow } = await serviceClient
          .from("demo_pins")
          .select("credits_used")
          .eq("pin_code", demo_pin)
          .single();
        if (pinRow) {
          await serviceClient
            .from("demo_pins")
            .update({ credits_used: Math.max(0, pinRow.credits_used - failed) })
            .eq("pin_code", demo_pin);
        }
      } else {
        // Refund salon credits
        const { data: profile } = await serviceClient
          .from("salon_profiles")
          .select("tryons_used")
          .eq("id", salonId)
          .single();
        if (profile) {
          await serviceClient
            .from("salon_profiles")
            .update({ tryons_used: Math.max(0, profile.tryons_used - failed) })
            .eq("id", salonId);
        }
      }
    }

    return json(
      { fitting_id: fittingId, completed, failed, status: fittingStatus },
      200,
      origin
    );
  } catch (err) {
    console.error("generate-fitting error:", err);
    return json({ error: "Internal server error" }, 500, getAllowedOrigin(req));
  }
});

function json(body: unknown, status: number, origin: string) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders(origin), "Content-Type": "application/json" },
  });
}

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
