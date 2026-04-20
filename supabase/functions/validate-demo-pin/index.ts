// Slice 6: demo users get a real Supabase auth session.
//
// Flow:
//   1. Validate PIN / expiry / credits (existing logic).
//   2. Lazy-create a companion auth.users row on first successful
//      validation — `auth_user_id` + `auth_password` on demo_pins. The 006
//      trigger auto-creates the matching salon_profiles row.
//   3. Sign in as that synthetic user with the known password → session
//      tokens. These go back to the client, which calls setSession() so
//      every query carries auth.uid() and passes RLS.
//   4. Auto-create a random-named bride + bundled portrait photo and a
//      trio of bundled dress photos so the onboarding flow is usable
//      end-to-end with no catalog setup.
//
// Deploy: supabase functions deploy validate-demo-pin --no-verify-jwt
// (Gotcha #1 — the project uses ES256 JWTs; the gateway can't verify
// them, so each function checks its own JWT internally.)
//
// Bundled assets live in ./assets.generated.ts (base64-inlined, built
// from ./assets/*.jpg via `npm run generate:demo-assets`). Supabase
// edge deploys bundle only .ts/.js, so we ship image bytes as
// constants rather than static files.

import { createClient } from "https://esm.sh/@supabase/supabase-js@2.103.0";
import { corsHeaders, getAllowedOrigin } from "../_shared/cors.ts";
import { createServiceClient } from "../_shared/supabase-client.ts";
import { DEMO_ASSETS } from "./assets.generated.ts";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SUPABASE_SERVICE_ROLE_KEY = Deno.env.get("SERVICE_ROLE_KEY")!;
const SUPABASE_ANON_KEY = Deno.env.get("SUPABASE_ANON_KEY")!;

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
    if (!/^[A-Za-z0-9]{8}$/.test(pin)) {
      return json({ valid: false, error: "Invalid PIN format" }, 400, origin);
    }

    const admin = createServiceClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY);
    const pinCode = pin.toUpperCase();

    const { data: pinRow, error: pinErr } = await admin
      .from("demo_pins")
      .select("id, credits_total, credits_used, expires_at, auth_user_id, auth_password")
      .eq("pin_code", pinCode)
      .single();

    if (pinErr || !pinRow) {
      return json({ valid: false, error: "Invalid PIN" }, 403, origin);
    }
    if (new Date(pinRow.expires_at) < new Date()) {
      return json({ valid: false, error: "PIN expired" }, 403, origin);
    }
    const remaining = pinRow.credits_total - pinRow.credits_used;
    if (remaining <= 0) {
      return json({ valid: false, error: "Credits exhausted" }, 402, origin);
    }

    // Lazy-create companion auth user on first validation.
    let authUserId = pinRow.auth_user_id as string | null;
    let password = pinRow.auth_password as string | null;
    const email = `demo-${pinRow.id}@internal.bridal`;

    if (!authUserId || !password) {
      password = crypto.randomUUID() + crypto.randomUUID();
      const { data: created, error: createErr } = await admin.auth.admin.createUser({
        email,
        password,
        email_confirm: true,
        user_metadata: { salon_name: "Demo Salon" },
      });
      if (createErr || !created?.user) {
        console.error("createUser failed:", createErr);
        return json({ valid: false, error: "Failed to initialize demo session" }, 500, origin);
      }
      authUserId = created.user.id;
      const { error: updErr } = await admin
        .from("demo_pins")
        .update({ auth_user_id: authUserId, auth_password: password })
        .eq("id", pinRow.id);
      if (updErr) {
        // Non-fatal; future validations will re-create. Worst case = orphan user.
        console.error("demo_pins update failed:", updErr);
      }
    }

    // Sign in to mint a session. Uses anon client since signInWithPassword
    // is a user-facing call — service-role can't sign in as another user.
    const authClient = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
      auth: { autoRefreshToken: false, persistSession: false },
    });
    const { data: signIn, error: signInErr } = await authClient.auth.signInWithPassword({
      email,
      password,
    });
    if (signInErr || !signIn?.session) {
      console.error("signInWithPassword failed:", signInErr);
      return json({ valid: false, error: "Failed to create demo session" }, 500, origin);
    }

    await ensureDemoBride(admin, authUserId);
    await ensureDemoDresses(admin, authUserId);

    return json(
      {
        valid: true,
        credits_remaining: remaining,
        credits_total: pinRow.credits_total,
        session: {
          access_token: signIn.session.access_token,
          refresh_token: signIn.session.refresh_token,
        },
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

// Classic / common women's first names. Picked at random per new demo
// bride so re-runs don't collide (and the salon list feels real).
const BRIDE_NAMES = [
  "Emma",
  "Olivia",
  "Sophia",
  "Isabella",
  "Charlotte",
  "Amelia",
  "Ava",
  "Mia",
  "Harper",
  "Evelyn",
  "Abigail",
  "Emily",
  "Ella",
  "Elizabeth",
  "Camila",
  "Luna",
  "Sofia",
  "Avery",
  "Mila",
  "Aria",
  "Scarlett",
  "Chloe",
  "Grace",
  "Lily",
  "Hannah",
];

function randomBrideName(): string {
  const i = Math.floor(Math.random() * BRIDE_NAMES.length);
  return BRIDE_NAMES[i];
}

// Dresses are shipped as bundled JPGs under ./assets/. Names describe
// the silhouette so the picker feels curated.
const DEMO_DRESSES: Array<{ name: string; file: string }> = [
  { name: "Mermaid Ivory", file: "dress-1.jpg" },
  { name: "Cloud Drama", file: "dress-2.jpg" },
  { name: "Lace Shimmer", file: "dress-3.jpg" },
];

const BRIDE_IMAGE_FILE = "bride-1.jpg";

// Idempotent: if the demo user already has a bride, do nothing. Otherwise
// create a bride with a random name + upload the bundled portrait.
async function ensureDemoBride(
  admin: ReturnType<typeof createServiceClient>,
  authUserId: string
): Promise<void> {
  const { data: existing, error } = await admin
    .from("brides")
    .select("id")
    .eq("salon_id", authUserId)
    .is("deleted_at", null)
    .limit(1);

  if (error) {
    console.error("bride lookup failed:", error);
    return;
  }
  if (existing && existing.length > 0) return;

  const { data: bride, error: brideErr } = await admin
    .from("brides")
    .insert({ salon_id: authUserId, name: randomBrideName() })
    .select("id")
    .single();

  if (brideErr || !bride) {
    console.error("bride insert failed:", brideErr);
    return;
  }

  try {
    const bytes = await readAsset(BRIDE_IMAGE_FILE);
    const path = `${authUserId}/demo-${crypto.randomUUID()}.jpg`;
    const { error: upErr } = await admin.storage
      .from("bride-photos")
      .upload(path, bytes, { contentType: "image/jpeg", upsert: false });
    if (upErr) {
      console.error("bride photo upload failed:", upErr);
      return;
    }
    const { error: photoErr } = await admin
      .from("bride_photos")
      .insert({ bride_id: bride.id, image_path: path });
    if (photoErr) console.error("bride_photos insert failed:", photoErr);
  } catch (err) {
    console.error("bride photo asset read failed:", err);
  }
}

// Seeded dresses so demo users have something to try on. Idempotent:
// skips if the user already has any active dresses. Keeps /catalog
// blocked for demo users (current behavior) while giving them a useful
// pre-curated set.
async function ensureDemoDresses(
  admin: ReturnType<typeof createServiceClient>,
  authUserId: string
): Promise<void> {
  const { data: existing, error } = await admin
    .from("dresses")
    .select("id")
    .eq("salon_id", authUserId)
    .is("deleted_at", null)
    .limit(1);

  if (error) {
    console.error("dress lookup failed:", error);
    return;
  }
  if (existing && existing.length > 0) return;

  for (const dress of DEMO_DRESSES) {
    try {
      const bytes = await readAsset(dress.file);
      const path = `${authUserId}/demo-${crypto.randomUUID()}.jpg`;
      const { error: upErr } = await admin.storage
        .from("dresses")
        .upload(path, bytes, { contentType: "image/jpeg", upsert: false });
      if (upErr) {
        console.error("dress upload failed:", upErr);
        continue;
      }
      const { error: dErr } = await admin
        .from("dresses")
        .insert({ salon_id: authUserId, image_path: path, name: dress.name });
      if (dErr) console.error("dress insert failed:", dErr);
    } catch (err) {
      console.error("dress asset read failed:", err);
    }
  }
}

async function readAsset(name: string): Promise<Uint8Array> {
  const bytes = DEMO_ASSETS[name];
  if (!bytes) throw new Error(`Unknown demo asset: ${name}`);
  return bytes;
}
