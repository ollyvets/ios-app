# Bridal Studio — Implementation Progress

> Last updated: 2026-05-25 (Session 8)

## Implementation Plan

| Phase | Description                                    | Status                                        |
| ----- | ---------------------------------------------- | --------------------------------------------- |
| 0     | Project scaffold + Tailwind + PWA config       | DONE                                          |
| 0     | DB schema + RLS + Storage buckets              | DONE                                          |
| 0     | Makefile + env config                          | DONE                                          |
| 0     | Supabase project created + migration applied   | DONE                                          |
| 0     | Edge Function secrets configured               | DONE                                          |
| 1     | Auth (login + middleware + demo PIN)           | DONE (screens written)                        |
| 1     | App shell + bottom nav + Home screen           | DONE (screens written)                        |
| 2     | Catalog (upload, view, delete dresses)         | DONE (screen written)                         |
| 3     | Try-On screen + validation + Processing screen | DONE (screens written + flow fixed)           |
| 3     | Edge Function generate-fitting                 | DONE                                          |
| 3     | Edge Function validate-demo-pin                | DONE                                          |
| 4     | Fittings list + Fitting details                | DONE (screens written)                        |
| 5     | Settings + PWA polish + Demo PINs              | PARTIALLY DONE                                |
| 6     | Deploy Edge Functions (--no-verify-jwt)        | DONE                                          |
| 6     | Deploy frontend + Verify                       | DONE (auto-deploy live; ibride-salon.web.app) |

## What's Done

### Session 1 (prior)

- Next.js 16 project created at `/Users/work/Documents/Projects/bridal-studio`
- Tailwind v4 configured with wireframe design tokens (CSS variables)
- PWA: manifest.json, service worker, SW register component
- Supabase client + TypeScript database types
- Auth context (login + demo PIN + session management)
- All screens written:
  - Login page (email/password + demo PIN link)
  - Demo PIN page
  - Home page (3 action cards + credits)
  - Catalog page (upload, view, delete, compression, progress, 50 limit)
  - Try-On page (dress grid multi-select, bride photo picker, credit validation)
  - Processing page (indeterminate progress, polling)
  - Fittings list (history, delete, status badges)
  - Fitting details (images, download, share, partial/full failure states)
  - Settings page (usage card, logout, support email)
- UI components: Button, Modal, TopBar, BottomNav
- Route groups: (auth) for login/demo, (app) for authenticated with bottom nav

### Session 2 (2026-04-14/15)

- **Fixed build type error**: `interface Database` → `type Database` (interfaces lack implicit index signatures in strict mode, breaking supabase-js GenericSchema constraint)
- **DB migration**: `supabase/migrations/001_schema.sql` — 6 tables, RLS, 6 RPC functions, 3 storage buckets
  - Tables: salon_profiles, dresses, fittings, fitting_images, credit_transactions, demo_pins
  - RPCs: get_remaining_credits, reserve_credits, consume_credits, refund_credits, validate_and_reserve_demo, refund_demo_credits
  - Storage: dresses, bride-photos, fitting-results (all private, folder-based RLS)
- **Supabase project created**: `adbhriravniuvmplwmjp` — migration applied via SQL Editor
- **Edge Function secrets set**: FASHN*API_KEY, SERVICE_ROLE_KEY (note: not SUPABASE* prefix)
- **Edge Function `generate-fitting`**: full FASHN integration — auth validation, credit reservation, FASHN API (waves of 5, 3s poll, 120s timeout, 429 backoff), result upload, status updates, refund on failure
- **Edge Function `validate-demo-pin`**: PIN format validation, expiry check, credits check
- **Shared CORS module**: `_shared/cors.ts` for studio.ibride.online + localhost
- **Frontend flow fix**: tryon → processing race condition fixed. Now: tryon stores params in sessionStorage → navigates to processing → processing calls Edge Function → navigates to results
- **No app token (TRYON_APP_SECRET)**: removed from Edge Functions — Supabase apikey auth is sufficient
- **Makefile + .env.example** created
- **.gitignore**: added `!.env.example` exception
- **tsconfig.json**: excluded `supabase/` from TypeScript checking (Deno files)
- **.env.local**: configured with Supabase URL + anon key
- **Build passes**: all 12 pages, zero type errors

### Session 3 (2026-04-15)

- **Fixed private storage buckets**: all frontend pages (catalog, tryon, fitting details) switched from `getPublicUrl` to `createSignedUrl` (1hr expiry)
- **Fixed empty src warning**: conditional rendering with shimmer placeholder while signed URLs load
- **Catalog full-height images**: removed fixed `h-[200px]` constraint, images display at natural aspect ratio
- **Simplified credit model**: removed `credit_transactions` table type and all RPC definitions (`get_remaining_credits`, `reserve_credits`, `consume_credits`, `refund_credits`) from TypeScript types — DB uses `tryons_limit`/`tryons_used` directly
- **Rewrote Edge Function `generate-fitting`**: replaced RPC credit calls with direct `tryons_used` increment/decrement; replaced `getPublicUrl` with `createSignedUrl` for FASHN API; direct `demo_pins` table queries instead of `validate_and_reserve_demo` RPC
- **Fixed ES256 JWT issue**: Edge Functions deployed with `--no-verify-jwt` — project uses asymmetric JWT (ES256) incompatible with gateway's HS256 check; auth handled inside functions
- **End-to-end generation verified**: CLI test confirmed fitting generation works (FASHN API + storage upload + status update)
- **Fixed fitting/dress delete**: RLS SELECT policies had `deleted_at IS NULL` which blocked soft-delete updates (PostgreSQL requires updated row to pass SELECT policy). Removed from both `fittings` and `dresses` tables — app queries handle filtering instead
- **Fitting details full-height images**: removed fixed `h-[280px]` constraint

### Session 4 (2026-04-18) — Week 1 process foundation

Goal: install the feature-dev process described in `/Users/work/.claude/plans/sequential-launching-brook.md` — robust feature-branch flow with AI reviewers + paranoid tests + CI + staging.

- **Project `.claude/` config**: `settings.json` (TS/Supabase/Firebase/gh permissions; deny push-to-main; deny destructive ops), `hooks/prettier-format.sh` (auto-format on Write/Edit), `hooks/block-push-main.sh` (PreToolUse block), `hooks/session-start-status.sh` (branch + uncommitted + last commit + last CI at session start).
- **Test stack installed**: `vitest`, `@vitest/coverage-v8`, `@testing-library/react`, `jsdom`, `@playwright/test`, `@axe-core/playwright`, `prettier`, `msw`. Configs: `vitest.config.ts` (jsdom + `@/*` alias + coverage thresholds), `playwright.config.ts` (iPhone 14 chromium, webkit deferred to Week 3 per plan risks).
- **Lib extractions for testability**: `src/lib/compress.ts` (extracted from catalog), `src/lib/credit.ts`, `src/lib/status-badge.ts`, `src/lib/format.ts`. Call sites updated in `catalog/page.tsx` and `fittings/page.tsx`.
- **5 anchor tests** written and green: `tests/unit/credit.test.ts` (14 tests), `tests/unit/status-badge.test.ts` (6), `tests/unit/compress.test.ts` (5), `tests/e2e/login.spec.ts`, `tests/e2e/visual.spec.ts` (baselines to be generated on first CI run), `supabase/functions/validate-demo-pin/test.ts` (Deno). Unit tests caught a real bug in initial `pickExtension` implementation.
- **CI pipeline**: `.github/workflows/ci.yml` with jobs `lint`, `typecheck`, `unit`, `edge-fn-test` (Deno), `build`, `e2e` (Playwright on chromium). `concurrency: cancel-in-progress` on PR refs. E2E needs staging Supabase secrets (`STAGING_SUPABASE_URL`, `STAGING_SUPABASE_ANON_KEY`) — see `docs/RUNBOOK.md` §4.
- **ESLint**: excluded `supabase/**` (Deno toolchain), downgraded `react-hooks/set-state-in-effect` from error → warn (7 pre-existing warnings in the codebase, tracked as cleanup debt).
- **Docs**: `docs/FEATURE_WORKFLOW.md` (the loop), `docs/RUNBOOK.md` (staging setup + operations + emergency playbook), expanded `AGENTS.md` with dev flow, promoted **Gotchas** section into `CLAUDE.md` (ES256 JWT, RLS no-deleted-at, private buckets, direct credit model, static export, sessionStorage bridge, `poll-tryon` unused, CORS allow list).
- **Makefile**: added `test`, `test-e2e`, `typecheck`, `format`, `format-check`, `supabase-up`, `seed-staging`, `check`, `deploy-preview`, `deploy-prod`.
- **`.gitignore`**: `/test-results`, `/playwright-report`, `/blob-report`, `/playwright/.cache`, `/supabase/.branches`, `/supabase/.temp`.
- **Seed fixture**: `tests/fixtures/seed.sql` — test salon + 3 demo PINs (`DEMO1234` valid, `EXPIRED5` expired, `EMPTY666` 0 credits) + 5 preloaded dresses.

Verification at session end:

- `npm run lint` → 0 errors, 7 warnings (tracked debt).
- `npx tsc --noEmit` → clean.
- `npm run format:check` → clean.
- `npm test` → 25/25 green.
- `npm run build` → static export succeeds.

Deliberately **not done** this session (belongs to Week 2+):

- 6 subagents (`.claude/agents/`) — not yet created.
- `/ship` and other skills (`.claude/commands/`) — not yet created.
- Firebase preview channel workflow (`deploy-preview.yml`) — Week 2.
- Production deploy workflow (`deploy.yml`) — Week 4.
- Full Level-3 test matrix (30+ E2E + 15 Deno + visual + axe) — Week 3.

### Session 5 (2026-04-19) — Week 2+3+4 shipped; prod auto-deploy live

Goal: ship the rest of the 4-week process rollout — reviewer subagents, /ship skill, preview channels, Week 3 edge-fn tests, Week 4 prod deploy pipeline.

- **Week 2 process infra** (PR #2, #3): 6 reviewer subagents in `.claude/agents/` (`feature-planner`, `test-writer`, `code-reviewer`, `supabase-dba`, `edge-fn-auditor`, `ui-reviewer`) with strict `VERDICT: PASS/BLOCK` contract on the 4 review agents. `/feature-start` + `/ship` skills in `.claude/commands/`. `docs/AI_REVIEW_PROCESS.md` codifies the contract. Firebase preview per PR via `deploy-preview.yml` with sticky URL comment. CORS allowlist extended with regex for `ibride-salon--pr-N-<hash>.web.app` + 4 deno tests covering exact origins, preview origins, homograph rejection, fallback.
- **Week 3 / Slice 3B edge-fn tests** (PR #4): Deno test count 7 → 30. Each edge fn now `export const handler = async (req) => {…}` with `Deno.serve` guarded by `if (import.meta.main)` — verified in Supabase's Deno runtime. New `_shared/supabase-client.ts` factory (`createServiceClient` / `createUserClient`) disables `autoRefreshToken` + `persistSession` (required to unblock Deno test leak sanitizer from auth-js setInterval). New `_shared/fashn_test.ts` (7 tests covering mock mode + real-mode fetch rejection). Per-function tests for OPTIONS, missing fields, malformed JSON. CI upgraded to `denoland/setup-deno@v2` with `--no-check` (supabase-js pulls `@types/node` which type-check fails without `deno install`).
- **Week 4 prod deploy** (PR #5): `.github/workflows/deploy.yml` — on push to main, runs build (prod env) → `supabase db push` → `supabase functions deploy --no-verify-jwt` → Firebase Hosting live channel. Concurrency group `prod-deploy`, `cancel-in-progress: false`. `/hotfix <desc>` skill (emergency path; requires explicit `YES`). `/progress-update` skill. Session-start hook now shows branch CI, last prod deploy, open PRs.
- **Prod first-deploy fix**: `supabase db push` failed because prod had tables but no rows in `schema_migrations`. Fixed by `supabase migration repair --status applied 001 002 003 004`.
- **Branch protection on main** via `gh api`: 6 required checks, linear history, no bypass, no force-push.
- **Staging Supabase**: `bridal-studio-staging` (Trembit Pro org, eu-west-1 Ireland, ref `valmgxxhjamrawjldqyr`) — migrations pushed, seed applied, functions deployed with `FASHN_MOCK=1`.
- **Prod secrets** set: `SUPABASE_ACCESS_TOKEN`, `PROD_SUPABASE_*`, `PROD_FASHN_API_KEY`, `FIREBASE_SERVICE_ACCOUNT_KEY`.

Verification at session end:

- All 8 CI checks green on PRs #2–#5.
- First prod deploy (run 24614233457) all 4 jobs green.
- `https://ibride-salon.web.app/` → 200, title "Bridal Studio".
- Prod edge-fn OPTIONS → 200.
- (`https://studio.ibride.online/` still fails SSL — pre-existing, unrelated.)

Deliberately **not done** this session:

- Slice 3C: 8 E2E spec files + axe a11y + visual baselines + PWA install.
- Slice 3D: `/migration-new` + `/edge-fn-new` scaffolding skills.
- `poll-tryon` cleanup (Gotcha #7) — dedicated `cleanup/` PR.
- 7 `react-hooks/set-state-in-effect` warnings — dedicated `fix/` PR.
- `format.ts` unit tests (tiny gap).
- Custom domain `studio.ibride.online` DNS/SSL.

Process is now fully usable: next change goes `/feature-start` → implement → `/ship` → preview smoke-test → squash-merge → prod auto-deploys.

### Session 6 (2026-04-19/20) — Brides feature, UX polish, resilient try-on

Twelve PRs shipped, spanning brides (Feature A), onboarding (Features B/C), UX polish, and the resilient try-on architecture.

**Brides feature — dedicated bride entity replaces ad-hoc photo-picker flow:**

- **PR #17/#18** (Slices 1–2) — `brides` + `bride_photos` schema, list / create / edit / soft-delete UI. `fittings.bride_id` FK added; tryon flow now pivots on a selected bride.
- **PR #20** (Slice 6) — demo PINs become real Supabase auth sessions. Eliminates the "virtual salon" hack; demo users get a pre-seeded bride on first login and go through the same code path as real salons.
- **PR #23** — per-bride fittings list on the bride detail page with thumbnails, delete, and back-to-bride routing.

**Onboarding + UX polish:**

- **PR #25** — prominent full-width Add CTA on Catalog + Brides; drops the top-right `+` button.
- **PR #26** — `salon_profiles.onboarded_at` (migration 012). First-login lands on `/settings/` with a welcome banner + quick-start; repeat logins go to `/home/`.
- **PR #27** — Home hero "Start a fitting" CTA, Fittings empty-state CTA, sonner toasts on 8 mutation call sites. `<Toaster position="top-center" richColors duration={2800}>` mounted once in `providers.tsx`.
- **PR #28** — adaptive quick-start: the first-run Profile card snapshots `dresses`/`brides` counts on mount and freezes a 3-state flow (add-dress → add-bride → done).
- **PR #19** — top-bar avatar across all `(app)` screens, driven by `salon_profiles.avatar_path`.

**Resilient try-on (PR #29):**

- `generate-fitting` now submits all FASHN jobs server-side in 5-parallel batches before returning. Browser no longer calls `submit-tryon` per image, so a closed tab after Generate never strands `fitting_images` rows with `status=processing AND fashn_job_id IS NULL`.
- New `cron-reconcile-fittings` edge function + migration 013 — pg_cron 20s schedule driving `poll-tryon` per active fitting. Fittings older than 10 min auto-fail + credits refund.
- Secrets live in Supabase Vault (`reconcile_functions_base`, `reconcile_cron_secret`) — Supabase hosted blocks `ALTER DATABASE SET` for custom GUCs.
- `/fittings/processing/` page deleted; tryon Generate routes straight to `/fittings/[id]/`, which polls every 5s while processing. Side-effect: fixes the router-replace yank when a user navigated away mid-generation.
- **PR #30** — progress banner back on `/fittings/[id]/` (merged to main, pending prod deploy).

**Infrastructure + hygiene:**

- **PR #21** — centralized `scripts/reset-staging-data.mjs` (invoked by CI at E2E start); curated demo assets.
- **PR #22** — `scripts/supabase-db-push.mjs` refuses to push if `.temp/project-ref` points at prod. Staging edge functions auto-deploy on merge via `deploy-staging-functions.yml`.
- **PR #24** — local Playwright recipe (`CI=1`) documented in CLAUDE.md Commands.
- **`deploy.yml` reorder**: build → edge-functions → migrate → hosting. Migration 013 schedules a cron that POSTs to an edge function; the old order had the cron fire against a 404 for ~60s.
- **Staging Vault + cron verified** on staging (2026-04-20); prod Vault provisioned via SQL Editor, cron healthy, smoke-proven.
- **`studio.ibride.online` SSL** — custom domain was half-added at `salon.ibride.online` (never completed) while `studio.ibride.online` had only a wildcard A record. Added `studio.ibride.online` to the Firebase site, swapped adm.tools wildcard for an explicit CNAME → `ibride-salon.web.app`, Let's Encrypt cert provisioned. Live.

**Prod deploy mode flipped** in session 5's tail: `deploy.yml` is now `workflow_dispatch`-only (not push-to-main). Merges keep main releasable; prod deploys when the user says so.

Verification at session end:

- Prod HEAD includes PRs #17–#29 + migration 013; PR #30 merged to main, prod still on #29 pending deploy.
- `https://studio.ibride.online/` → 200 with valid cert.
- Prod `cron-reconcile-fittings` firing every 20s, 200 responses, idle baseline.
- Resilience smoke-test (staging): direct-API `generate-fitting` → no browser polling → cron finalized within one cycle (<20s).

### Session 7 (2026-04-21 → 05-21) — Admin panel + try-on engine swapped to OpenAI gpt-image-2

Backfill: a month of merged work that was never logged (PROGRESS.md jumped from Session 6 straight to here). Grouped by theme; full per-PR detail lives in the commits and the auto-memory `project_current_state`.

**Admin panel (PRs #40–#43):** foundation salon list + create (#40), top-up credits (#41), suspend/unsuspend (#42), recent-fittings list on salon detail (#43).

**Try-on engine migrated FASHN → OpenAI gpt-image-2 (PRs #45, #48–#51):**

- #45 — gpt-image-2 replaces FASHN as primary try-on provider.
- #48 — `TRYON_PROVIDER` fails closed (no silent FASHN fallback).
- #49 — retry gpt-image-2 on `moderation_blocked` / 5xx / 429 with per-class backoff.
- #50 — fall back to FASHN when gpt-image-2 hard-blocks on moderation; new `fitting_images.provider` column (migration 020).
- #51 — "her body as-is" preservation block (stops slimming plus-size brides); FASHN `generation_mode` balanced→quality.

**Auth / security (PRs #46–#47):** closed the unauthenticated edge-fn pipeline — deleted legacy fns, gated `poll-tryon` (#46); unified demo identity on `auth_user_id`, restored demo Generate (#47).

**UX + credits (PRs #35–#38):** toasts for background try-on completion, upload failures, and a 10%-remaining low-credit warning (#35/#36/#37); new salons default to 100 try-on credits, was 200 (#38).

**Chore (PRs #32, #34):** generated PWA icons; fixed bottom-nav click-to-navigate test flake.

**Debt / gotchas surfaced (now in auto-memory):**

- `deploy-staging-functions.yml` doesn't run migrations → schema-touching slices silently break staging until manual `db:push` (bit us on #50 / migration 020).
- CI test glob (`find -name "test.ts"`) misses `*_test.ts` files → 31+ try-on tests don't gate CI.
- OpenAI moderation classifier is non-deterministic on borderline sheer dresses; FASHN passes the cases OpenAI hard-blocks.
- Pre-existing OpenAI-path refund gap: `markFailed` can beat the reconcile cron's pending count.

**Customers:** dorinaacheldayev (sheer-dress moderation cluster — addressed by #49/#50); Pure Bride password reset (2026-05-17). **Prod deploys:** #45–#48 early May; #49/#50/#51 on 2026-05-17 (prod HEAD `c40c6c5`).

### Session 8 (2026-05-25) — Prod limit bumps + recovered a dead deploy

- Ops (no commits): raised salon "La Novia" (Victoria, `3673267@gmail.com`) try-on limit 150→1000 via direct `salon_profiles` data update — she was maxed at 150/150.
- Shipped the catalog dress cap 50→100 to prod (commit `7b89657`). It had been stuck: the 2026-05-21 prod deploy failed at the edge-functions job (`Unauthorized` — expired `SUPABASE_ACCESS_TOKEN`), and since hosting/migrate are downstream, the frontend bump never shipped — prod silently served 50 for 4 days.
- Fix: rotated the `SUPABASE_ACCESS_TOKEN` secret, re-ran `deploy.yml` — all four jobs green, `7b89657` now live (prod HEAD `c40c6c5` → `7b89657`).
- Gotcha: the catalog dress limit is a global frontend constant (`MAX_DRESSES` in `catalog/page.tsx`), not per-salon — can't raise it for one salon without a code deploy affecting all. And a failed prod deploy at an early job leaves migrations + frontend unshipped (chain: build → edge-functions → migrate → hosting).
- Note: the dress limit is client-side JS; salons see the new cap on next app reload (SW serves scripts network-first), no re-login needed.
- Debt: GH Actions still on Node 20 (forced to Node 24 on 2026-06-02) — needs an action-version bump PR.
- Next: consider per-salon dress limits; bump GH Actions to Node 24.

## Next Steps

1. **Deploy PR #30 to prod** when ready — `gh workflow run deploy.yml`. Pure frontend change; no migrations, no edge-fn changes.
2. **Slice 3C — E2E test matrix gaps**: several specs now exist (brides, bride-tryon, bride-fittings, catalog-silent-upload-error, first-login, ux-polish, login, visual). Still missing: axe-core a11y assertions on every test, visual regression baselines across all critical states, PWA install test.
3. **Slice 3D — scaffolding skills**: `/migration-new <desc>` and `/edge-fn-new <name>` skills that scaffold + auto-invoke `supabase-dba` / `edge-fn-auditor`. Zero traction.
4. **Cleanup PRs** (each standalone, non-blocking):
   - `fix/set-state-in-effect`: refactor 7 warnings currently downgraded from error.
   - `tests/format-ts`: add unit tests for `src/lib/format.ts` (the only lib helper without tests).
   - `cleanup/submit-tryon`: after PR #29 soak time, remove `submit-tryon` edge function — kept for now as a fallback for stale browser sessions post-deploy, but no live callers.
5. **Tech-debt / polish**:
   - Nav-click flake in CI after login — `bottom-nav.spec.ts:35` uses a 15s timeout, `salon-profile.spec.ts:24` switched from click to `page.goto`. Only reproduces in CI's `npx serve` path; not worth chasing unless it spreads.
   - Credit display for demo users shows `profile.tryons_limit - tryons_used` (default 200) while the real ceiling is `demo_pins.credits_total` (10). Cosmetic — enforcement works.

## Known Issues

1. **React effect tech debt**: 7 `set-state-in-effect` warnings (downgraded from error). Tracked, not blocking.
2. **Node 20 actions deprecation warning** in CI — no action required until GitHub flips the default (June 2026).

## Key Decisions

- **Separate project** from iBride main app (separate DB, separate URL, separate codebase)
- **Next.js + React + Tailwind** instead of Flutter Web (better PWA on iOS)
- **Manual PWA** instead of next-pwa package (simpler, more control)
- **Tailwind v4** CSS-based config (no tailwind.config.ts)
- **studio.ibride.online** as URL
- **EN only** (no i18n)
- **Same FASHN API key** as iBride
- **No TRYON_APP_SECRET** — Supabase apikey auth sufficient for Edge Functions
- **Server-side FASHN submission + cron reconcile (PR #29, 2026-04-20)** — `generate-fitting` submits FASHN jobs in 5-parallel batches before returning (~3–6s). A `pg_cron` job every 20s invokes `poll-tryon` for each processing fitting so results finalize even when the browser is closed. Fittings older than 10 min auto-fail with credits refund. Replaces the original "synchronous before returning" architecture that forced the user to keep the tab open.
- **salon_profiles.id = auth.uid()** — salon's user ID is the salon ID (simplifies RLS)
- **Demo PINs**: pin ID used as virtual salon_id for demo fittings
- **Private storage buckets** — all 3 buckets (dresses, bride-photos, fitting-results) are private; frontend uses `createSignedUrl` (1hr expiry) instead of `getPublicUrl`
- **Simple credit model** — `tryons_limit`/`tryons_used` on salon_profiles, no RPCs or credit_transactions table
- **Edge Functions deployed with --no-verify-jwt** — Supabase project uses ES256 JWT (asymmetric), incompatible with Edge Function gateway's HS256 check; auth handled inside functions via `getUser()`
- **No `deleted_at IS NULL` in RLS** — soft-delete filtering done in app queries, not RLS policies (PostgreSQL requires updated rows to pass SELECT policy, which blocks soft-delete updates)
