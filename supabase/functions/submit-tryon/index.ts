import { createClient } from "https://esm.sh/@supabase/supabase-js@2.103.0";
import { corsHeaders, getAllowedOrigin } from "../_shared/cors.ts";

const FASHN_API_KEY = Deno.env.get("FASHN_API_KEY")!;
const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SUPABASE_SERVICE_ROLE_KEY = Deno.env.get("SERVICE_ROLE_KEY")!;

interface RequestBody {
  fitting_image_id: string;
  fitting_id: string;
  garment_url: string;
  bride_photo_url: string;
}

Deno.serve(async (req) => {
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

    const serviceClient = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY);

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

    // Submit job to FASHN
    const runResp = await fetch("https://api.fashn.ai/v1/run", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${FASHN_API_KEY}`,
      },
      body: JSON.stringify({
        model_name: "tryon-max",
        inputs: {
          model_image: bride_photo_url,
          product_image: garment_url,
          resolution: "1k",
          generation_mode: "balanced",
          output_format: "png",
        },
      }),
    });

    if (!runResp.ok) {
      const errText = await runResp.text();
      const errorMsg = `FASHN API error ${runResp.status}: ${errText}`;
      await serviceClient
        .from("fitting_images")
        .update({ status: "failed", error_message: errorMsg, completed_at: new Date().toISOString() })
        .eq("id", fitting_image_id);
      return json({ error: errorMsg }, 200, origin);
    }

    const runData = await runResp.json();
    if (!runData.id) {
      const errorMsg = "No job ID returned from FASHN";
      await serviceClient
        .from("fitting_images")
        .update({ status: "failed", error_message: errorMsg, completed_at: new Date().toISOString() })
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
});

function json(body: unknown, status: number, origin: string) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders(origin), "Content-Type": "application/json" },
  });
}
