import { corsHeaders, getAllowedOrigin } from "../_shared/cors.ts";
import { fashnRun } from "../_shared/fashn.ts";
import { createServiceClient } from "../_shared/supabase-client.ts";

const FASHN_API_KEY = Deno.env.get("FASHN_API_KEY")!;
const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SUPABASE_SERVICE_ROLE_KEY = Deno.env.get("SERVICE_ROLE_KEY")!;

interface RequestBody {
  fitting_image_id: string;
  fitting_id: string;
  garment_url: string;
  bride_photo_url: string;
}

export const handler = async (req: Request): Promise<Response> => {
  const origin = getAllowedOrigin(req);

  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders(origin) });
  }

  try {
    const body: RequestBody = await req.json();
    const { fitting_image_id, fitting_id, garment_url, bride_photo_url } = body;

    if (!fitting_image_id || !fitting_id || !garment_url || !bride_photo_url) {
      return json({ error: "Missing required fields" }, 200, origin);
    }

    const serviceClient = createServiceClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY);

    // Verify fitting_images row exists and is processing
    const { data: imgRow, error: imgErr } = await serviceClient
      .from("fitting_images")
      .select("id, status")
      .eq("id", fitting_image_id)
      .eq("fitting_id", fitting_id)
      .single();

    if (imgErr || !imgRow) {
      return json({ error: "Fitting image not found" }, 200, origin);
    }
    if (imgRow.status !== "processing") {
      return json({ error: "Image already processed" }, 200, origin);
    }

    // Submit job to FASHN (or mock)
    let runData: { id: string };
    try {
      runData = await fashnRun({
        garmentUrl: garment_url,
        brideUrl: bride_photo_url,
        apiKey: FASHN_API_KEY,
      });
    } catch (err) {
      const errorMsg = err instanceof Error ? err.message : String(err);
      await serviceClient
        .from("fitting_images")
        .update({
          status: "failed",
          error_message: errorMsg,
          completed_at: new Date().toISOString(),
        })
        .eq("id", fitting_image_id);
      return json({ error: errorMsg }, 200, origin);
    }

    // Save FASHN job ID to DB
    await serviceClient
      .from("fitting_images")
      .update({ fashn_job_id: runData.id })
      .eq("id", fitting_image_id);

    return json({ fashn_job_id: runData.id }, 200, origin);
  } catch (err) {
    console.error("submit-tryon error:", err);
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
