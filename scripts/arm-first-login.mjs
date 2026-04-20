#!/usr/bin/env node
// scripts/arm-first-login.mjs
//
// Flip salon_profiles.onboarded_at to NULL on the staging test salon so the
// next login exercises the first-run onboarding path. Useful for manual
// smoke-testing PR #26 and anyone else re-testing the welcome-banner +
// Continue-to-Home flow on the preview URL.
//
// Staging-only: refuses if the service-role points at a known prod ref.
//
// Usage:
//   node scripts/arm-first-login.mjs --email=staging@bridal.test
//
// Env:
//   STAGING_SUPABASE_URL (or SUPABASE_STAGING_URL)
//   STAGING_SUPABASE_SERVICE_ROLE (or SUPABASE_STAGING_SERVICE_ROLE)
//
// Loads .env.staging.local automatically if the env isn't already set.

import { readFileSync, existsSync } from "node:fs";
import { resolve } from "node:path";
import { createClient } from "@supabase/supabase-js";

const PROD_REFS = new Set(["adbhriravniuvmplwmjp"]);

function loadEnvFile(path) {
  if (!existsSync(path)) return;
  const text = readFileSync(path, "utf8");
  for (const rawLine of text.split("\n")) {
    const line = rawLine.trim();
    if (!line || line.startsWith("#")) continue;
    const eq = line.indexOf("=");
    if (eq === -1) continue;
    const key = line.slice(0, eq).trim();
    const val = line
      .slice(eq + 1)
      .trim()
      .replace(/^['"]|['"]$/g, "");
    if (!process.env[key]) process.env[key] = val;
  }
}

loadEnvFile(resolve(process.cwd(), ".env.staging.local"));

const url = process.env.STAGING_SUPABASE_URL || process.env.SUPABASE_STAGING_URL;
const serviceRole =
  process.env.STAGING_SUPABASE_SERVICE_ROLE || process.env.SUPABASE_STAGING_SERVICE_ROLE;

if (!url || !serviceRole) {
  console.error(
    "[arm-first-login] Missing env. Need STAGING_SUPABASE_URL + STAGING_SUPABASE_SERVICE_ROLE."
  );
  process.exit(1);
}

const refMatch = url.match(/https:\/\/([a-z0-9]+)\.supabase\.co/i);
const ref = refMatch?.[1];
if (ref && PROD_REFS.has(ref)) {
  console.error(`[arm-first-login] REFUSING — URL ${url} matches a known prod ref.`);
  process.exit(2);
}

const emailArg = process.argv.find((a) => a.startsWith("--email="));
const email = emailArg ? emailArg.slice("--email=".length) : "staging@bridal.test";

const admin = createClient(url, serviceRole, {
  auth: { persistSession: false, autoRefreshToken: false },
});

const { data: userList, error: listErr } = await admin.auth.admin.listUsers();
if (listErr) {
  console.error(`[arm-first-login] Could not list users: ${listErr.message}`);
  process.exit(1);
}

const user = userList.users.find((u) => u.email === email);
if (!user) {
  console.error(`[arm-first-login] User ${email} not found on ${url}.`);
  process.exit(1);
}

const { error: updateErr } = await admin
  .from("salon_profiles")
  .update({ onboarded_at: null })
  .eq("id", user.id);

if (updateErr) {
  console.error(`[arm-first-login] Update failed: ${updateErr.message}`);
  process.exit(1);
}

console.log(
  `[arm-first-login] ✓ Cleared onboarded_at for ${email} on ${ref ?? url}. Next login will land on /settings.`
);
