import { corsHeaders, getAllowedOrigin } from "../_shared/cors.ts";
import { fashnStatus } from "../_shared/fashn.ts";
import { createServiceClient, createUserClient } from "../_shared/supabase-client.ts";

const FASHN_API_KEY = Deno.env.get("FASHN_API_KEY")!;
const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SUPABASE_ANON_KEY = Deno.env.get("SUPABASE_ANON_KEY")!;
const SUPABASE_SERVICE_ROLE_KEY = Deno.env.get("SERVICE_ROLE_KEY")!;
const POLL_TRYON_SECRET = Deno.env.get("POLL_TRYON_SECRET") ?? "";
const SIGNED_URL_EXPIRY = 600;

interface RequestBody {
  fitting_id: string;
  salon_id: string;
  // demo_pin used to be passed by callers so the refund path could look up
  // demo_pins by pin_code. After Slice 2 (demo identity unification), demo
  // and real fittings both have fittings.salon_id = salon_profiles.id, and
  // we derive demo state by looking up demo_pins.auth_user_id = salon_id.
  // Field tolerated in body for backward-compat with old browser tabs but
  // unused.
  demo_pin?: string | null;
}

export const handler = async (req: Request): Promise<Response> => {
  const origin = getAllowedOrigin(req);

  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders(origin) });
  }

  try {
    const body: RequestBody = await req.json();
    const { fitting_id, salon_id } = body;

    if (!fitting_id || !salon_id) {
      return json({ error: "Missing required fields" }, 200, origin);
    }

    // Auth gate. Two legitimate callers:
    //   1. cron-reconcile-fittings (service-side) — sends x-internal-secret.
    //   2. Browser polling on /fittings/[id]/ — sends user JWT; we verify
    //      auth.getUser().id === salon_id below.
    // The function writes credit refunds keyed on salon_id (from body), so an
    // unauth'd caller could otherwise spoof their own salon_id and steal
    // credits from any salon with failed images. Same anti-pattern as the
    // deleted submit-tryon / process-image; gating it here.
    //
    // Demo and real both pass the user-JWT check identically: after Slice 2,
    // fittings.salon_id is always a salon_profiles.id (demo's = the synthetic
    // auth user), so user.id === salon_id holds for both flows.
    const internalSecret = req.headers.get("x-internal-secret") ?? "";
    const isInternal = !!POLL_TRYON_SECRET && internalSecret === POLL_TRYON_SECRET;

    if (!isInternal) {
      const authHeader = req.headers.get("Authorization");
      if (!authHeader?.startsWith("Bearer ")) {
        return json({ error: "Missing authorization" }, 200, origin);
      }
      const jwt = authHeader.slice(7);
      const userClient = createUserClient(SUPABASE_URL, SUPABASE_ANON_KEY, jwt);
      const {
        data: { user },
        error: userError,
      } = await userClient.auth.getUser();
      if (userError || !user) {
        return json({ error: "Invalid session" }, 200, origin);
      }
      if (user.id !== salon_id) {
        return json({ error: "Unauthorized salon" }, 200, origin);
      }
    }

    const serviceClient = createServiceClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY);

    // Get all fitting_images for this fitting
    const { data: allImages, error: fetchErr } = await serviceClient
      .from("fitting_images")
      .select("id, dress_id, status, fashn_job_id")
      .eq("fitting_id", fitting_id);

    if (fetchErr || !allImages) {
      return json({ error: "Failed to fetch fitting images" }, 200, origin);
    }

    // Find pending images that have a FASHN job ID
    const pending = allImages.filter((img) => img.status === "processing" && img.fashn_job_id);

    // fashnStatus's mock branch composites the dress thumbnail into the
    // bride photo to synthesize a visibly-distinct result per look. Fetch
    // both the bride signed URL (once) and the dress signed URLs (per
    // unique dress in this poll batch) so each iteration has what it needs.
    let bridePhotoUrlForMock = "";
    const dressUrlByDressId = new Map<string, string>();
    if (pending.length > 0) {
      const { data: fittingRow } = await serviceClient
        .from("fittings")
        .select("bride_photo_path")
        .eq("id", fitting_id)
        .single();
      if (fittingRow?.bride_photo_path) {
        const { data: signed } = await serviceClient.storage
          .from("bride-photos")
          .createSignedUrl(fittingRow.bride_photo_path, SIGNED_URL_EXPIRY);
        if (signed?.signedUrl) bridePhotoUrlForMock = signed.signedUrl;
      }

      const uniqueDressIds = Array.from(new Set(pending.map((i) => i.dress_id)));
      const { data: dressRows } = await serviceClient
        .from("dresses")
        .select("id, image_path")
        .in("id", uniqueDressIds);
      for (const d of dressRows || []) {
        const { data: signed } = await serviceClient.storage
          .from("dresses")
          .createSignedUrl(d.image_path, SIGNED_URL_EXPIRY);
        if (signed?.signedUrl) dressUrlByDressId.set(d.id, signed.signedUrl);
      }
    }

    // Check each pending image's FASHN status
    for (const img of pending) {
      try {
        const status = await fashnStatus(
          img.fashn_job_id,
          FASHN_API_KEY,
          bridePhotoUrlForMock,
          dressUrlByDressId.get(img.dress_id)
        );

        if (status.status === "rate_limited") {
          // Skip this image, try next poll
          continue;
        }

        if (status.status === "completed") {
          // Download result and upload to storage
          const imageResp = await fetch(status.outputUrl);
          const imageBuffer = await imageResp.arrayBuffer();
          const storagePath = `${salon_id}/${fitting_id}/${img.dress_id}-${crypto.randomUUID()}.png`;

          const { error: uploadErr } = await serviceClient.storage
            .from("fitting-results")
            .upload(storagePath, imageBuffer, { contentType: "image/png" });

          const now = new Date().toISOString();
          if (uploadErr) {
            await serviceClient
              .from("fitting_images")
              .update({
                status: "failed",
                error_message: `Storage upload failed: ${uploadErr.message}`,
                completed_at: now,
              })
              .eq("id", img.id);
          } else {
            await serviceClient
              .from("fitting_images")
              .update({ status: "completed", generated_image_path: storagePath, completed_at: now })
              .eq("id", img.id);
          }
        } else if (status.status === "failed") {
          const errorMsg = `FASHN generation failed: ${status.error}`;
          await serviceClient
            .from("fitting_images")
            .update({
              status: "failed",
              error_message: errorMsg,
              completed_at: new Date().toISOString(),
            })
            .eq("id", img.id);
        }
        // If still processing — do nothing, next poll will check again
      } catch (err) {
        console.error(`poll-tryon error for image ${img.id}:`, err);
        // Don't fail the whole poll — continue checking other images
      }
    }

    // Recount statuses after updates
    const { data: updatedImages } = await serviceClient
      .from("fitting_images")
      .select("status")
      .eq("fitting_id", fitting_id);

    const counts = {
      completed: 0,
      failed: 0,
      processing: 0,
    };
    for (const img of updatedImages || []) {
      if (img.status === "completed") counts.completed++;
      else if (img.status === "failed") counts.failed++;
      else counts.processing++;
    }

    // Finalize if no more processing
    let fittingStatus = "processing";
    if (counts.processing === 0) {
      if (counts.completed === 0) fittingStatus = "failed";
      else if (counts.failed > 0) fittingStatus = "partial_failed";
      else fittingStatus = "completed";

      // CAS: only first writer finalizes
      const { data: updated } = await serviceClient
        .from("fittings")
        .update({ status: fittingStatus })
        .eq("id", fitting_id)
        .eq("status", "processing")
        .select("id");

      if (updated && updated.length > 0) {
        // Collect error messages
        if (counts.failed > 0) {
          const { data: failedRows } = await serviceClient
            .from("fitting_images")
            .select("error_message")
            .eq("fitting_id", fitting_id)
            .eq("status", "failed");

          const errorMessages = (failedRows || [])
            .map((r: { error_message: string | null }) => r.error_message)
            .filter(Boolean);

          if (errorMessages.length > 0) {
            await serviceClient
              .from("fittings")
              .update({ error_message: errorMessages.join("; ") })
              .eq("id", fitting_id);
          }

          // Refund credits for failed images. Demo and real both store
          // fittings.salon_id = salon_profiles.id; disambiguate by looking
          // up demo_pins by auth_user_id. Demo hit → refund demo bucket;
          // miss → refund real salon.
          const { data: demoRow } = await serviceClient
            .from("demo_pins")
            .select("id, credits_used")
            .eq("auth_user_id", salon_id)
            .maybeSingle();

          if (demoRow) {
            await serviceClient
              .from("demo_pins")
              .update({ credits_used: Math.max(0, demoRow.credits_used - counts.failed) })
              .eq("id", demoRow.id);
          } else {
            const { data: profile } = await serviceClient
              .from("salon_profiles")
              .select("tryons_used")
              .eq("id", salon_id)
              .single();
            if (profile) {
              await serviceClient
                .from("salon_profiles")
                .update({ tryons_used: Math.max(0, profile.tryons_used - counts.failed) })
                .eq("id", salon_id);
            }
          }
        }
      }
    }

    return json(
      {
        status: fittingStatus,
        completed: counts.completed,
        failed: counts.failed,
        processing: counts.processing,
      },
      200,
      origin
    );
  } catch (err) {
    console.error("poll-tryon error:", err);
    return json({ error: "Internal server error" }, 200, getAllowedOrigin(req));
  }
};

if (import.meta.main) Deno.serve(handler);

function json(body: unknown, status: number, origin: string) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders(origin), "Content-Type": "application/json" },
  });
}
