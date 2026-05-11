#!/usr/bin/env node
// scripts/reset-staging-data.mjs
//
// Wipes all application data for a single salon on STAGING Supabase — so
// manual smoke-tests and /ship preview runs start from a clean slate. The
// auth user + salon_profiles row are preserved; everything else (dresses,
// brides, bride_photos, fittings, fitting_images, credit_transactions,
// storage objects under {salon_id}/**) is hard-deleted.
//
// Also resets demo PINs so the demo E2E spec doesn't exhaust the 10-credit
// allowance over CI runs: for each demo_pins row with auth_user_id set, we
// wipe that synthetic user's data (same tables as the email user) and zero
// out demo_pins.credits_used. The synthetic user itself is preserved so
// validate-demo-pin's lazy-create stays a no-op.
//
// Safety:
// - Refuses to run if SUPABASE_URL matches a known prod project ref.
// - Defaults to dry-run; pass `--yes` to actually delete.
//
// Env (accepts either naming convention — CI uses STAGING_SUPABASE_*,
// local .env files typically use SUPABASE_STAGING_*):
//   STAGING_SUPABASE_URL           | SUPABASE_STAGING_URL
//   STAGING_SUPABASE_SERVICE_ROLE  | SUPABASE_STAGING_SERVICE_ROLE
//   (falls back to NEXT_PUBLIC_SUPABASE_URL for URL)
//
// Usage:
//   npm run reset:staging -- --email=<addr> [--yes]

import { createClient } from "@supabase/supabase-js";

const PROD_REFS = new Set(["adbhriravniuvmplwmjp"]);

const args = new Map();
for (const arg of process.argv.slice(2)) {
  if (arg === "--yes") args.set("yes", true);
  else if (arg.startsWith("--email=")) args.set("email", arg.slice("--email=".length));
}

const email = args.get("email") ?? "staging@bridal.test";
const apply = !!args.get("yes");
const url =
  process.env.STAGING_SUPABASE_URL ||
  process.env.SUPABASE_STAGING_URL ||
  process.env.NEXT_PUBLIC_SUPABASE_URL;
const serviceRoleKey =
  process.env.STAGING_SUPABASE_SERVICE_ROLE || process.env.SUPABASE_STAGING_SERVICE_ROLE;

if (!url || !serviceRoleKey) {
  console.error(
    "[reset] Missing staging URL / service-role env vars.\n" +
      "  Accepted: (STAGING_SUPABASE_URL | SUPABASE_STAGING_URL) and\n" +
      "            (STAGING_SUPABASE_SERVICE_ROLE | SUPABASE_STAGING_SERVICE_ROLE).\n" +
      "  Try: set -a; source .env.staging.local; set +a; npm run reset:staging"
  );
  process.exit(1);
}

// Safety: refuse against prod.
for (const ref of PROD_REFS) {
  if (url.includes(ref)) {
    console.error(`[reset] REFUSING — URL looks like a prod project (${ref}).`);
    process.exit(2);
  }
}

const admin = createClient(url, serviceRoleKey, {
  auth: { autoRefreshToken: false, persistSession: false },
});

console.log(
  `[reset] target: ${email}\n[reset] url:    ${url}\n[reset] mode:   ${apply ? "APPLY" : "dry-run"}`
);

// 1. Locate the salon via auth user.
const { data: list, error: listErr } = await admin.auth.admin.listUsers({ page: 1, perPage: 200 });
if (listErr) {
  console.error("[reset] listUsers failed:", listErr.message);
  process.exit(3);
}
const user = list.users.find((u) => (u.email ?? "").toLowerCase() === email.toLowerCase());
if (!user) {
  console.error(`[reset] No auth user for ${email} — nothing to reset.`);
  process.exit(4);
}
const salonId = user.id;
console.log(`[reset] salon_id: ${salonId}`);

// Wipe a single salon's child rows + storage objects. Same logic for the
// email user and demo synthetic users.
//   - dresses first — its deletion cascades to fitting_images.dress_id.
//   - fittings next — brides can't be deleted before fittings because
//     fittings.bride_id uses ON DELETE RESTRICT (migration 005). Deleting
//     fittings is always safe; remaining fitting_images cascade-drop.
//   - brides next — cascades to bride_photos.
//   - credit_transactions last — fitting_id set-null when fittings went,
//     but salon_id rows survive; wipe here.
async function wipeSalon(id, label) {
  const tables = ["dresses", "fittings", "brides", "credit_transactions"];
  const counts = {};
  for (const table of tables) {
    const { count, error } = await admin
      .from(table)
      .select("*", { count: "exact", head: true })
      .eq("salon_id", id);
    if (error) {
      console.error(`[reset] count ${table} (${label}) failed:`, error.message);
      process.exit(5);
    }
    counts[table] = count ?? 0;
    console.log(`[reset]   ${label}/${table.padEnd(20)} ${counts[table]} row(s)`);
  }
  if (apply) {
    for (const table of tables) {
      if (counts[table] === 0) continue;
      const { error } = await admin.from(table).delete().eq("salon_id", id);
      if (error) {
        console.error(`[reset] delete from ${table} (${label}) failed:`, error.message);
        process.exit(6);
      }
    }
  }

  // Storage: list recursively + remove under {salon_id}/.
  const buckets = ["dresses", "bride-photos", "fitting-results"];
  for (const bucket of buckets) {
    const paths = await listAll(bucket, id);
    console.log(`[reset]   ${label}/${bucket.padEnd(20)} ${paths.length} file(s)`);
    if (apply && paths.length > 0) {
      const CHUNK = 100;
      for (let i = 0; i < paths.length; i += CHUNK) {
        const slice = paths.slice(i, i + CHUNK);
        const { error } = await admin.storage.from(bucket).remove(slice);
        if (error) {
          console.error(`[reset] remove from ${bucket} (${label}) failed:`, error.message);
          process.exit(7);
        }
      }
    }
  }
}

async function listAll(bucket, prefix) {
  const { data, error } = await admin.storage.from(bucket).list(prefix, { limit: 1000 });
  if (error || !data) return [];
  const out = [];
  for (const entry of data) {
    const full = prefix ? `${prefix}/${entry.name}` : entry.name;
    // supabase "folder" entries have id === null
    if (entry.id === null) {
      out.push(...(await listAll(bucket, full)));
    } else {
      out.push(full);
    }
  }
  return out;
}

await wipeSalon(salonId, "salon");

if (apply) {
  // Reset usage counter so the smoke-test sees a fresh credit balance. Also
  // re-stamp onboarded_at so the default staging state routes to /home on
  // login — `first-login.spec.ts` flips it to NULL inside its own test.
  const { error: profileErr } = await admin
    .from("salon_profiles")
    .update({ tryons_used: 0, onboarded_at: new Date().toISOString() })
    .eq("id", salonId);
  if (profileErr) console.warn("[reset] salon_profiles reset:", profileErr.message);
  else console.log("[reset] salon_profiles.tryons_used = 0, onboarded_at = now()");
}

// Demo PIN reset. Demo Generate now writes fittings.salon_id = auth_user_id
// (Slice 2), so each demo synthetic user accumulates the same per-salon
// state and needs the same wipe. Without this, the demo E2E spec exhausts
// its 10-credit allowance after ~10 CI runs.
const { data: demoPins, error: demoErr } = await admin
  .from("demo_pins")
  .select("id, pin_code, auth_user_id, credits_used");

if (demoErr) {
  console.warn("[reset] demo_pins lookup failed:", demoErr.message);
} else {
  for (const pin of demoPins ?? []) {
    if (!pin.auth_user_id) continue;
    console.log(`[reset] demo PIN ${pin.pin_code} (auth_user_id ${pin.auth_user_id})`);
    await wipeSalon(pin.auth_user_id, `demo:${pin.pin_code}`);
    if (apply) {
      const { error: pinErr } = await admin
        .from("demo_pins")
        .update({ credits_used: 0 })
        .eq("id", pin.id);
      if (pinErr) console.warn(`[reset] demo_pins ${pin.pin_code} reset:`, pinErr.message);
      else console.log(`[reset] demo_pins.${pin.pin_code}.credits_used = 0`);

      const { error: synthErr } = await admin
        .from("salon_profiles")
        .update({ tryons_used: 0 })
        .eq("id", pin.auth_user_id);
      if (synthErr)
        console.warn(`[reset] synthetic salon_profiles ${pin.pin_code} reset:`, synthErr.message);
    }
  }
}

if (apply) {
  console.log("[reset] done.");
} else {
  console.log("[reset] dry-run complete — re-run with `--yes` to apply.");
}
