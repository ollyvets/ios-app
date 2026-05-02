// admin-update-salon — bumps a salon's tryons_limit by a fixed +50 delta.
//
// Flow:
//   1. Extract caller's JWT, resolve user.id via anon client.
//   2. Service-client rpc('is_admin', {p_user_id}) to gate the write.
//   3. Validate body: salon_id is uuid, delta === 50 (no other values).
//   4. UPDATE salon_profiles SET tryons_limit = tryons_limit + delta
//      WHERE id = salon_id, return the new row.
//   5. Append to credit_transactions with reason='admin_topup' for audit.
//
// Expected failures (auth, validation, missing salon) return HTTP 200 with
// `{ error }` so supabase-js functions.invoke surfaces the real message.
// Same pattern as admin-create-salon + generate-fitting.
//
// Deploy: supabase functions deploy admin-update-salon --no-verify-jwt
// (Gotcha #1 — ES256 JWTs aren't HS256-verifiable by the gateway.)

import { corsHeaders, getAllowedOrigin } from "../_shared/cors.ts";
import { createServiceClient, createUserClient } from "../_shared/supabase-client.ts";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SUPABASE_ANON_KEY = Deno.env.get("SUPABASE_ANON_KEY")!;
const SUPABASE_SERVICE_ROLE_KEY = Deno.env.get("SERVICE_ROLE_KEY")!;

const TOPUP_DELTA = 50;

interface RequestBody {
  salon_id?: unknown;
  delta?: unknown;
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
    const delta = typeof body.delta === "number" ? body.delta : NaN;

    if (!isUuid(salonId)) {
      return json({ error: "Invalid salon_id" }, 200, origin);
    }
    // Only exactly +50 is accepted. Admins tap the button multiple times to
    // top up by larger amounts. No custom deltas → no way to over- or
    // under-credit by a typo.
    if (delta !== TOPUP_DELTA) {
      return json({ error: `Delta must be exactly ${TOPUP_DELTA}` }, 200, origin);
    }

    // Read-modify-write is fine here: tryons_limit updates are rare and
    // strictly monotonic via this endpoint (no concurrent "subtract"
    // operations exist). If we ever add decrement, switch to an RPC that
    // does the arithmetic server-side in one statement.
    const { data: before, error: readErr } = await admin
      .from("salon_profiles")
      .select("id, salon_name, tryons_limit, tryons_used")
      .eq("id", salonId)
      .single();
    if (readErr || !before) {
      return json({ error: "Salon not found" }, 200, origin);
    }

    const newLimit = before.tryons_limit + delta;
    const { data: updated, error: updateErr } = await admin
      .from("salon_profiles")
      .update({ tryons_limit: newLimit })
      .eq("id", salonId)
      .select("id, salon_name, tryons_limit, tryons_used")
      .single();
    if (updateErr || !updated) {
      return json({ error: updateErr?.message ?? "Update failed" }, 200, origin);
    }

    // Audit log — best-effort. Append-only table, no unique index, no way
    // for this insert to legitimately conflict. If it fails we don't roll
    // back the credit grant (the salon already has them); we just surface
    // a warning so it can be reconciled manually.
    const { error: txErr } = await admin.from("credit_transactions").insert({
      salon_id: salonId,
      amount: delta,
      reason: "admin_topup",
    });

    return json(
      {
        salon: updated,
        audit_warning: txErr?.message ?? null,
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

// Lowercase UUID v1-v5 shape check. Exported for tests. Accepts any version
// because we trust the value came from a Supabase-assigned row id.
export function isUuid(s: string): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(s);
}
