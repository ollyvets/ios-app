// admin-suspend-salon — pause a salon's access without deleting any data.
//
// Flow:
//   1. Extract caller's JWT, resolve user.id.
//   2. is_admin() check via service client.
//   3. Validate body: salon_id is uuid, suspended is bool.
//   4. UPDATE salon_profiles SET suspended_at = (suspended ? now() : null).
//
// Suspending does not touch any other table — dresses, brides, fittings,
// credit_transactions all stay intact. Unsuspend restores full access.
//
// Deploy: supabase functions deploy admin-suspend-salon --no-verify-jwt
// (Gotcha #1 — ES256 JWTs aren't HS256-verifiable by the gateway.)
//
// All expected errors return HTTP 200 with { error } body. Same pattern as
// admin-create-salon + admin-update-salon.

import { corsHeaders, getAllowedOrigin } from "../_shared/cors.ts";
import { createServiceClient, createUserClient } from "../_shared/supabase-client.ts";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SUPABASE_ANON_KEY = Deno.env.get("SUPABASE_ANON_KEY")!;
const SUPABASE_SERVICE_ROLE_KEY = Deno.env.get("SERVICE_ROLE_KEY")!;

interface RequestBody {
  salon_id?: unknown;
  suspended?: unknown;
}

export const handler = async (req: Request): Promise<Response> => {
  const origin = getAllowedOrigin(req);

  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders(origin) });
  }

  try {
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
    if (rpcErr) {
      return json({ error: "Admin check failed" }, 200, origin);
    }
    if (!isAdmin) {
      return json({ error: "Forbidden" }, 200, origin);
    }

    const body = (await req.json()) as RequestBody;
    const salonId = typeof body.salon_id === "string" ? body.salon_id : "";
    const suspended = typeof body.suspended === "boolean" ? body.suspended : null;

    if (!isUuid(salonId)) {
      return json({ error: "Invalid salon_id" }, 200, origin);
    }
    if (suspended === null) {
      return json({ error: "`suspended` must be boolean" }, 200, origin);
    }

    // Self-suspend guard — an admin flipping their own salon off would lock
    // themselves out on next login. Cheap to detect; better surfaced now
    // than via a support ticket.
    if (salonId === user.id && suspended) {
      return json({ error: "Cannot suspend your own salon" }, 200, origin);
    }

    const { data: updated, error: updateErr } = await admin
      .from("salon_profiles")
      .update({ suspended_at: suspended ? new Date().toISOString() : null })
      .eq("id", salonId)
      .select("id, salon_name, tryons_limit, tryons_used, suspended_at")
      .single();
    if (updateErr || !updated) {
      return json({ error: updateErr?.message ?? "Update failed" }, 200, origin);
    }

    return json({ salon: updated }, 200, origin);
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
