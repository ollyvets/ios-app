// tryon-openai-test — admin-only edge function that runs the full gpt-image-2
// try-on pipeline against a chosen bride photo + dress and returns the result
// inline. Used to validate quality on real staging data; the live tryon flow
// goes through tryon-openai-worker (same shared pipeline, different envelope).
//
// Deploy: supabase functions deploy tryon-openai-test --no-verify-jwt
// (Gotcha #1 — ES256 JWTs aren't HS256-verifiable by the gateway.)
//
// Expected errors return HTTP 200 with { error } body — same pattern as the
// admin-* functions; supabase-js hides non-2xx response bodies.

import { corsHeaders, getAllowedOrigin } from "../_shared/cors.ts";
import { createServiceClient, createUserClient } from "../_shared/supabase-client.ts";
import { runOpenAITryon } from "../_shared/tryon-pipeline.ts";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SUPABASE_ANON_KEY = Deno.env.get("SUPABASE_ANON_KEY")!;
const SUPABASE_SERVICE_ROLE_KEY = Deno.env.get("SERVICE_ROLE_KEY")!;
const OPENAI_API_KEY = Deno.env.get("OPENAI_API_KEY") ?? "";

interface RequestBody {
  bride_photo_id?: unknown;
  dress_id?: unknown;
}

export const handler = async (req: Request): Promise<Response> => {
  const origin = getAllowedOrigin(req);

  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders(origin) });
  }

  try {
    // Auth — admin only.
    const authHeader = req.headers.get("Authorization");
    if (!authHeader?.startsWith("Bearer ")) {
      return json({ error: "Missing auth token" }, 200, origin);
    }
    const jwt = authHeader.slice(7);
    const userClient = createUserClient(SUPABASE_URL, SUPABASE_ANON_KEY, jwt);
    const {
      data: { user },
      error: userErr,
    } = await userClient.auth.getUser();
    if (userErr || !user) {
      return json({ error: "Invalid session" }, 200, origin);
    }

    const admin = createServiceClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY);
    const { data: isAdmin, error: rpcErr } = await admin.rpc("is_admin", {
      p_user_id: user.id,
    });
    if (rpcErr) return json({ error: "Admin check failed" }, 200, origin);
    if (!isAdmin) return json({ error: "Forbidden" }, 200, origin);

    const body = (await req.json()) as RequestBody;
    const bridePhotoId = typeof body.bride_photo_id === "string" ? body.bride_photo_id : "";
    const dressId = typeof body.dress_id === "string" ? body.dress_id : "";
    if (!isUuid(bridePhotoId) || !isUuid(dressId)) {
      return json({ error: "bride_photo_id and dress_id must be uuids" }, 200, origin);
    }

    const result = await runOpenAITryon(admin, {
      bridePhotoId,
      dressId,
      apiKey: OPENAI_API_KEY,
    });
    if (!result.ok) {
      return json({ error: result.error }, 200, origin);
    }

    return json(
      {
        prompt: result.data.prompt,
        b64_png: result.data.b64Png,
        captions: result.data.captions,
      },
      200,
      origin
    );
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Unknown error";
    return json({ error: msg }, 200, origin);
  }
};

if (import.meta.main) Deno.serve(handler);

function json(body: unknown, status: number, origin: string) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders(origin), "Content-Type": "application/json" },
  });
}

// Exported for tests.
export function isUuid(s: string): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(s);
}
