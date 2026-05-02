// admin-create-salon — creates a new salon auth user and returns the temp
// password so the admin can share it with the salon owner out-of-band.
//
// Flow:
//   1. Extract caller's JWT from Authorization header, resolve user.id.
//   2. Check is_admin(user.id) via service client.
//   3. Validate body (email, salon_name, tryons_limit).
//   4. auth.admin.createUser({ email_confirm: true }) with a random password;
//      the migration-006 trigger auto-inserts the matching salon_profiles row
//      with `salon_name` from user_metadata.
//   5. If tryons_limit differs from the default (100), bump it.
//   6. Return { salon_id, email, temp_password }.
//
// Deploy: supabase functions deploy admin-create-salon --no-verify-jwt
// (Gotcha #1 — ES256 JWTs aren't HS256-verifiable by the gateway.)
//
// Credit limits are constrained to multiples of 50 starting at 50, capped at
// 10,000. Higher caps can land when a real billing story exists.
//
// All expected errors (auth, validation, duplicate email) return HTTP 200
// with `{ error }` in the body. supabase-js `functions.invoke` treats any
// non-2xx response as a generic FunctionsHttpError and hides the body, so
// we reserve non-2xx for truly unexpected faults. Same pattern as
// generate-fitting.

import { corsHeaders, getAllowedOrigin } from "../_shared/cors.ts";
import { createServiceClient, createUserClient } from "../_shared/supabase-client.ts";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SUPABASE_ANON_KEY = Deno.env.get("SUPABASE_ANON_KEY")!;
const SUPABASE_SERVICE_ROLE_KEY = Deno.env.get("SERVICE_ROLE_KEY")!;

const DEFAULT_TRYONS_LIMIT = 100;
const MIN_TRYONS_LIMIT = 50;
const MAX_TRYONS_LIMIT = 10_000;
const CREDIT_INCREMENT = 50;
const PASSWORD_LENGTH = 20;

interface RequestBody {
  email?: unknown;
  salon_name?: unknown;
  tryons_limit?: unknown;
}

export const handler = async (req: Request): Promise<Response> => {
  const origin = getAllowedOrigin(req);

  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders(origin) });
  }

  try {
    // 1. Auth — resolve caller from bearer token.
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

    // 2. Admin check — service client bypasses RLS, but is_admin() is SECURITY
    //    DEFINER anyway so this would work from the user client too.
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

    // 3. Body validation.
    const body = (await req.json()) as RequestBody;
    const email = typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
    const salonName = typeof body.salon_name === "string" ? body.salon_name.trim() : "";
    const tryonsLimit =
      typeof body.tryons_limit === "number" ? body.tryons_limit : DEFAULT_TRYONS_LIMIT;

    if (!isValidEmail(email)) {
      return json({ error: "Invalid email" }, 200, origin);
    }
    if (salonName.length < 1 || salonName.length > 80) {
      return json({ error: "Salon name must be 1–80 chars" }, 200, origin);
    }
    if (
      !Number.isInteger(tryonsLimit) ||
      tryonsLimit < MIN_TRYONS_LIMIT ||
      tryonsLimit > MAX_TRYONS_LIMIT ||
      tryonsLimit % CREDIT_INCREMENT !== 0
    ) {
      return json(
        {
          error: `Credits must be multiples of ${CREDIT_INCREMENT} between ${MIN_TRYONS_LIMIT} and ${MAX_TRYONS_LIMIT}`,
        },
        200,
        origin
      );
    }

    // 4. Create auth user + rely on the 006 trigger to create salon_profiles.
    const tempPassword = generatePassword(PASSWORD_LENGTH);
    const { data: created, error: createErr } = await admin.auth.admin.createUser({
      email,
      password: tempPassword,
      email_confirm: true,
      user_metadata: { salon_name: salonName },
    });
    if (createErr || !created.user) {
      const msg = createErr?.message ?? "createUser failed";
      return json({ error: msg }, 200, origin);
    }

    // 5. Adjust the auto-created salon_profiles row if the admin requested a
    //    non-default limit. The trigger always seeds tryons_limit=100.
    if (tryonsLimit !== DEFAULT_TRYONS_LIMIT) {
      const { error: updateErr } = await admin
        .from("salon_profiles")
        .update({ tryons_limit: tryonsLimit })
        .eq("id", created.user.id);
      if (updateErr) {
        // Don't roll back the auth user — the salon is still usable at 100
        // credits. Surface the detail so the admin can fix via SQL.
        return json(
          {
            salon_id: created.user.id,
            email,
            temp_password: tempPassword,
            warning: `Salon created but credit adjust failed: ${updateErr.message}`,
          },
          200,
          origin
        );
      }
    }

    return json(
      {
        salon_id: created.user.id,
        email,
        temp_password: tempPassword,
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

// Exported for tests. Plain regex — we rely on the auth.admin.createUser call
// to do real validation; this is just a cheap guard against obviously-broken
// inputs so we don't waste a round trip.
export function isValidEmail(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email);
}

// Cryptographically random password, URL-safe base64 trimmed to fixed length.
// Exported for tests.
export function generatePassword(length: number): string {
  const bytes = new Uint8Array(Math.ceil((length * 3) / 4));
  crypto.getRandomValues(bytes);
  const b64 = btoa(String.fromCharCode(...bytes))
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/g, "");
  return b64.slice(0, length);
}
