#!/usr/bin/env node
// scripts/supabase-db-push.mjs
//
// Guarded wrapper for `supabase db push`. Refuses to run if the CLI is
// linked to a known prod project ref — mirror of `PROD_REFS` in
// scripts/reset-staging-data.mjs. Fixes the 2026-04-19 incident where a
// stale `supabase/.temp/project-ref` silently aimed `db push` at prod.
//
// Prod deploys go through .github/workflows/deploy.yml, which sets
// PROD_SUPABASE_REF explicitly — this wrapper only gates local /
// interactive pushes that rely on the linked ref.
//
// Usage:
//   npm run db:push          # forwards to supabase db push --linked
//   npm run db:push -- --dry-run
//
// Override (only when you *know* you're pushing to prod — pairs with
// the workflow-dispatch deploy):
//   ALLOW_PROD_PUSH=1 npm run db:push

import { readFileSync, existsSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { resolve } from "node:path";

const PROD_REFS = new Set(["adbhriravniuvmplwmjp"]);
const LINK_FILE = resolve(process.cwd(), "supabase/.temp/project-ref");

const allowProd = process.env.ALLOW_PROD_PUSH === "1";
const linkedRef = existsSync(LINK_FILE) ? readFileSync(LINK_FILE, "utf8").trim() : "";

if (!linkedRef) {
  console.error(
    "[db-push] No linked project. Run `supabase link --project-ref <staging-ref>` first."
  );
  process.exit(1);
}

if (PROD_REFS.has(linkedRef) && !allowProd) {
  console.error(
    `[db-push] REFUSING — linked project "${linkedRef}" is prod.\n` +
      `          Prod migrations ship via .github/workflows/deploy.yml.\n` +
      `          If you truly need to push from your terminal, set ALLOW_PROD_PUSH=1.`
  );
  process.exit(2);
}

const passthrough = process.argv.slice(2);
const args = ["supabase", "db", "push", "--linked", ...passthrough];

console.log(`[db-push] target: ${linkedRef}`);
console.log(`[db-push] running: npx ${args.join(" ")}`);

const result = spawnSync("npx", args, { stdio: "inherit" });
process.exit(result.status ?? 1);
