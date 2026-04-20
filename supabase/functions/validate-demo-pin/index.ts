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
//   4. Auto-create a "Demo Bride" + placeholder photo if the demo user
//      has none, so the onboarding bride flow has something to click.
//
// Deploy: supabase functions deploy validate-demo-pin --no-verify-jwt
// (Gotcha #1 — the project uses ES256 JWTs; the gateway can't verify
// them, so each function checks its own JWT internally.)

import { createClient } from "https://esm.sh/@supabase/supabase-js@2.103.0";
import { corsHeaders, getAllowedOrigin } from "../_shared/cors.ts";
import { createServiceClient } from "../_shared/supabase-client.ts";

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

// Idempotent: if the demo user already has a bride, do nothing. Otherwise
// create "Demo Bride" + upload a placeholder portrait to bride-photos.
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
    .insert({ salon_id: authUserId, name: "Demo Bride" })
    .select("id")
    .single();

  if (brideErr || !bride) {
    console.error("bride insert failed:", brideErr);
    return;
  }

  try {
    const bytes = await getPlaceholderBytes();
    const path = `${authUserId}/demo-${crypto.randomUUID()}.png`;
    const { error: upErr } = await admin.storage
      .from("bride-photos")
      .upload(path, bytes, { contentType: "image/png", upsert: false });
    if (upErr) {
      console.error("placeholder upload failed:", upErr);
      return;
    }
    const { error: photoErr } = await admin
      .from("bride_photos")
      .insert({ bride_id: bride.id, image_path: path });
    if (photoErr) console.error("bride_photos insert failed:", photoErr);
  } catch (err) {
    console.error("placeholder generation failed:", err);
  }
}

// Seeded dresses so demo users have something to try on. Idempotent:
// skips if the user already has any active dresses. Keeps /catalog
// blocked for demo users (current behavior) while giving them a useful
// pre-curated set.
const DEMO_DRESSES: Array<{
  name: string;
  top: [number, number, number];
  bottom: [number, number, number];
}> = [
  { name: "Ivory Dream", top: [0xfa, 0xf6, 0xee], bottom: [0xe8, 0xd9, 0xc4] },
  { name: "Blush Rose", top: [0xf6, 0xdc, 0xd8], bottom: [0xd6, 0xa1, 0x9c] },
  { name: "Champagne Glow", top: [0xf5, 0xe9, 0xcd], bottom: [0xc6, 0xa8, 0x71] },
];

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
      const bytes = await getGradientBytes(dress.top, dress.bottom);
      const path = `${authUserId}/demo-${crypto.randomUUID()}.png`;
      const { error: upErr } = await admin.storage
        .from("dresses")
        .upload(path, bytes, { contentType: "image/png", upsert: false });
      if (upErr) {
        console.error("dress upload failed:", upErr);
        continue;
      }
      const { error: dErr } = await admin
        .from("dresses")
        .insert({ salon_id: authUserId, image_path: path, name: dress.name });
      if (dErr) console.error("dress insert failed:", dErr);
    } catch (err) {
      console.error("dress generation failed:", err);
    }
  }
}

// Generate a tiny portrait-oriented PNG once per function instance. Lives
// in module scope so repeat invocations reuse the bytes. imagescript is the
// same dep the FASHN mock compositor already uses.
let cachedPlaceholder: Uint8Array | null = null;

async function getPlaceholderBytes(): Promise<Uint8Array> {
  if (cachedPlaceholder) return cachedPlaceholder;
  cachedPlaceholder = await getGradientBytes([0xfa, 0xf9, 0xf7], [0xef, 0xe1, 0xde]);
  return cachedPlaceholder;
}

async function getGradientBytes(
  top: [number, number, number],
  bottom: [number, number, number]
): Promise<Uint8Array> {
  const { Image } = await import("https://deno.land/x/imagescript@1.2.17/mod.ts");

  const W = 640;
  const H = 800;
  const img = new Image(W, H);

  // Direct bitmap access (RGBA bytes) is simpler to reason about than
  // packed uint32 colors and avoids sign-extension gotchas.
  const bmp = img.bitmap as unknown as Uint8Array;
  for (let y = 0; y < H; y++) {
    const t = y / (H - 1);
    const r = Math.round(top[0] + (bottom[0] - top[0]) * t);
    const g = Math.round(top[1] + (bottom[1] - top[1]) * t);
    const b = Math.round(top[2] + (bottom[2] - top[2]) * t);
    const rowStart = y * W * 4;
    for (let x = 0; x < W; x++) {
      const i = rowStart + x * 4;
      bmp[i] = r;
      bmp[i + 1] = g;
      bmp[i + 2] = b;
      bmp[i + 3] = 255;
    }
  }

  return await img.encode();
}
