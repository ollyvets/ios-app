import { corsHeaders, getAllowedOrigin } from "../_shared/cors.ts";
import { createServiceClient } from "../_shared/supabase-client.ts";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SUPABASE_SERVICE_ROLE_KEY = Deno.env.get("SERVICE_ROLE_KEY")!;
export const handler = async (req: Request): Promise<Response> => {
  const origin = getAllowedOrigin(req);

  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders(origin) });
  }

  try {
    const { pin } = await req.json();
    if (!pin || typeof pin !== "string") {
      return json({ valid: false, error: "Missing PIN" }, 400, origin);
    }

    // Validate PIN format: 8 chars, alphanumeric
    if (!/^[A-Za-z0-9]{8}$/.test(pin)) {
      return json({ valid: false, error: "Invalid PIN format" }, 400, origin);
    }

    const serviceClient = createServiceClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY);

    // Look up PIN (case-insensitive)
    const { data: pinRow, error } = await serviceClient
      .from("demo_pins")
      .select("id, credits_total, credits_used, expires_at, pin_hash")
      .eq("pin_code", pin.toUpperCase())
      .single();

    if (error || !pinRow) {
      return json({ valid: false, error: "Invalid PIN" }, 403, origin);
    }

    // Check expiration
    if (new Date(pinRow.expires_at) < new Date()) {
      return json({ valid: false, error: "PIN expired" }, 403, origin);
    }

    // Check credits
    const remaining = pinRow.credits_total - pinRow.credits_used;
    if (remaining <= 0) {
      return json({ valid: false, error: "Credits exhausted" }, 402, origin);
    }

    return json(
      {
        valid: true,
        credits_remaining: remaining,
        credits_total: pinRow.credits_total,
      },
      200,
      origin
    );
  } catch (err) {
    console.error("validate-demo-pin error:", err);
    return json({ valid: false, error: "Internal server error" }, 500, getAllowedOrigin(req));
  }
};

if (import.meta.main) Deno.serve(handler);

function json(body: unknown, status: number, origin: string) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders(origin), "Content-Type": "application/json" },
  });
}
