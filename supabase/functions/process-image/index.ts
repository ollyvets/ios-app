import { corsHeaders, getAllowedOrigin } from "../_shared/cors.ts";
import { FASHN_MOCK, fashnRun, fashnStatus } from "../_shared/fashn.ts";
import { createServiceClient } from "../_shared/supabase-client.ts";

const FASHN_API_KEY = Deno.env.get("FASHN_API_KEY")!;
const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SUPABASE_SERVICE_ROLE_KEY = Deno.env.get("SERVICE_ROLE_KEY")!;
const POLL_INTERVAL_MS = 2000;
const MAX_POLL_ITERATIONS = 25; // ~50s polling, leaves ~10s for API call + upload

interface RequestBody {
  fitting_image_id: string;
  fitting_id: string;
  dress_id: string;
  garment_url: string;
  bride_photo_url: string;
  salon_id: string;
  demo_pin: string | null;
}

export const handler = async (req: Request): Promise<Response> => {
  const origin = getAllowedOrigin(req);

  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders(origin) });
  }

  const serviceClient = createServiceClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY);

  let body: RequestBody;
  try {
    body = await req.json();
  } catch {
    return json({ error: "Invalid JSON body" }, 400, origin);
  }

  const {
    fitting_image_id,
    fitting_id,
    dress_id,
    garment_url,
    bride_photo_url,
    salon_id,
    demo_pin,
  } = body;

  if (!fitting_image_id || !fitting_id || !garment_url || !bride_photo_url || !salon_id) {
    return json({ error: "Missing required fields" }, 400, origin);
  }

  // Verify the fitting_images row exists and is still processing
  const { data: imgRow, error: imgErr } = await serviceClient
    .from("fitting_images")
    .select("id, status")
    .eq("id", fitting_image_id)
    .eq("fitting_id", fitting_id)
    .single();

  if (imgErr || !imgRow) {
    return json({ error: "Fitting image not found" }, 404, origin);
  }
  if (imgRow.status !== "processing") {
    return json({ error: "Image already processed", status: imgRow.status }, 409, origin);
  }

  // Process the image through FASHN
  let errorMsg: string | null = null;

  try {
    // 1. Submit job to FASHN (or mock)
    const run = await fashnRun({
      garmentUrl: garment_url,
      brideUrl: bride_photo_url,
      apiKey: FASHN_API_KEY,
    });

    // 2. Poll for completion
    let resultUrl: string | null = null;
    for (let i = 0; i < MAX_POLL_ITERATIONS; i++) {
      // Mock mode short-circuits: first poll returns completed.
      if (!FASHN_MOCK) await sleep(POLL_INTERVAL_MS);

      const status = await fashnStatus(run.id, FASHN_API_KEY, bride_photo_url, garment_url);

      if (status.status === "rate_limited") {
        await sleep(5000);
        continue;
      }
      if (status.status === "completed") {
        resultUrl = status.outputUrl;
        break;
      }
      if (status.status === "failed") {
        throw new Error(`FASHN generation failed: ${status.error}`);
      }
    }

    if (!resultUrl) throw new Error("FASHN polling timeout");

    // 3. Download and upload result
    const imageResp = await fetch(resultUrl);
    const imageBuffer = await imageResp.arrayBuffer();
    const storagePath = `${salon_id}/${fitting_id}/${dress_id}-${crypto.randomUUID()}.png`;

    const { error: uploadErr } = await serviceClient.storage
      .from("fitting-results")
      .upload(storagePath, imageBuffer, { contentType: "image/png" });

    if (uploadErr) throw new Error(`Storage upload failed: ${uploadErr.message}`);

    // 4. Mark image as completed
    await serviceClient
      .from("fitting_images")
      .update({ status: "completed", generated_image_path: storagePath })
      .eq("id", fitting_image_id);
  } catch (err) {
    errorMsg = err instanceof Error ? err.message : String(err);
    console.error(`process-image error for ${fitting_image_id}:`, errorMsg);

    await serviceClient
      .from("fitting_images")
      .update({ status: "failed", error_message: errorMsg })
      .eq("id", fitting_image_id);
  }

  // 5. Finalize: check if all siblings are done
  await finalize(serviceClient, fitting_id, salon_id, demo_pin);

  return json({ success: errorMsg === null, error: errorMsg }, errorMsg ? 200 : 200, origin);
};

if (import.meta.main) Deno.serve(handler);

async function finalize(
  // deno-lint-ignore no-explicit-any
  serviceClient: any,
  fittingId: string,
  salonId: string,
  demoPin: string | null
) {
  // Check if any siblings are still processing
  const { data: siblings } = await serviceClient
    .from("fitting_images")
    .select("status")
    .eq("fitting_id", fittingId);

  if (!siblings) return;

  const stillProcessing = siblings.some((s: { status: string }) => s.status === "processing");
  if (stillProcessing) return; // not the last writer

  // All done — compute final status
  const completedCount = siblings.filter(
    (s: { status: string }) => s.status === "completed"
  ).length;
  const failedCount = siblings.filter((s: { status: string }) => s.status === "failed").length;

  let fittingStatus: string;
  if (completedCount === 0) fittingStatus = "failed";
  else if (failedCount > 0) fittingStatus = "partial_failed";
  else fittingStatus = "completed";

  // CAS: only update if fitting is still in 'processing' (prevents double-finalize)
  const { data: updated } = await serviceClient
    .from("fittings")
    .update({ status: fittingStatus })
    .eq("id", fittingId)
    .eq("status", "processing")
    .select("id");

  // Only the CAS winner refunds credits
  if (!updated || updated.length === 0) return;

  // Collect error messages for the fitting record
  if (failedCount > 0) {
    const { data: failedRows } = await serviceClient
      .from("fitting_images")
      .select("error_message")
      .eq("fitting_id", fittingId)
      .eq("status", "failed");

    const errorMessages = (failedRows || [])
      .map((r: { error_message: string | null }) => r.error_message)
      .filter(Boolean);

    if (errorMessages.length > 0) {
      await serviceClient
        .from("fittings")
        .update({ error_message: errorMessages.join("; ") })
        .eq("id", fittingId);
    }

    // Refund credits for failed images
    if (demoPin) {
      const { data: pinRow } = await serviceClient
        .from("demo_pins")
        .select("credits_used")
        .eq("pin_code", demoPin)
        .single();
      if (pinRow) {
        await serviceClient
          .from("demo_pins")
          .update({ credits_used: Math.max(0, pinRow.credits_used - failedCount) })
          .eq("pin_code", demoPin);
      }
    } else {
      const { data: profile } = await serviceClient
        .from("salon_profiles")
        .select("tryons_used")
        .eq("id", salonId)
        .single();
      if (profile) {
        await serviceClient
          .from("salon_profiles")
          .update({ tryons_used: Math.max(0, profile.tryons_used - failedCount) })
          .eq("id", salonId);
      }
    }
  }
}

function json(body: unknown, status: number, origin: string) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders(origin), "Content-Type": "application/json" },
  });
}

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
