# Bridal Studio — Implementation Progress

> Last updated: 2026-04-15 (Session 3)

## Implementation Plan

| Phase | Description | Status |
|-------|-------------|--------|
| 0 | Project scaffold + Tailwind + PWA config | DONE |
| 0 | DB schema + RLS + Storage buckets | DONE |
| 0 | Makefile + env config | DONE |
| 0 | Supabase project created + migration applied | DONE |
| 0 | Edge Function secrets configured | DONE |
| 1 | Auth (login + middleware + demo PIN) | DONE (screens written) |
| 1 | App shell + bottom nav + Home screen | DONE (screens written) |
| 2 | Catalog (upload, view, delete dresses) | DONE (screen written) |
| 3 | Try-On screen + validation + Processing screen | DONE (screens written + flow fixed) |
| 3 | Edge Function generate-fitting | DONE |
| 3 | Edge Function validate-demo-pin | DONE |
| 4 | Fittings list + Fitting details | DONE (screens written) |
| 5 | Settings + PWA polish + Demo PINs | PARTIALLY DONE |
| 6 | Deploy Edge Functions (--no-verify-jwt) | DONE |
| 6 | Deploy frontend + Verify | TODO |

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
- **Edge Function secrets set**: FASHN_API_KEY, SERVICE_ROLE_KEY (note: not SUPABASE_ prefix)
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

## Next Steps
1. **PWA icons**: generate actual icons (placeholder paths in manifest)
2. **Hosting**: set up studio.ibride.online (Vercel or Firebase)
3. **Settings page**: complete remaining functionality
4. **Demo PIN flow**: end-to-end testing

## Known Issues
1. **PWA icons**: Placeholder paths in manifest, actual icons not generated
2. **Hosting**: Need to set up studio.ibride.online (Vercel or Firebase)

## Key Decisions
- **Separate project** from iBride main app (separate DB, separate URL, separate codebase)
- **Next.js + React + Tailwind** instead of Flutter Web (better PWA on iOS)
- **Manual PWA** instead of next-pwa package (simpler, more control)
- **Tailwind v4** CSS-based config (no tailwind.config.ts)
- **studio.ibride.online** as URL
- **EN only** (no i18n)
- **Same FASHN API key** as iBride
- **No TRYON_APP_SECRET** — Supabase apikey auth sufficient for Edge Functions
- **Synchronous Edge Function** — generate-fitting processes all FASHN jobs before returning (30-45s), processing page shows animation while waiting
- **salon_profiles.id = auth.uid()** — salon's user ID is the salon ID (simplifies RLS)
- **Demo PINs**: pin ID used as virtual salon_id for demo fittings
- **Private storage buckets** — all 3 buckets (dresses, bride-photos, fitting-results) are private; frontend uses `createSignedUrl` (1hr expiry) instead of `getPublicUrl`
- **Simple credit model** — `tryons_limit`/`tryons_used` on salon_profiles, no RPCs or credit_transactions table
- **Edge Functions deployed with --no-verify-jwt** — Supabase project uses ES256 JWT (asymmetric), incompatible with Edge Function gateway's HS256 check; auth handled inside functions via `getUser()`
- **No `deleted_at IS NULL` in RLS** — soft-delete filtering done in app queries, not RLS policies (PostgreSQL requires updated rows to pass SELECT policy, which blocks soft-delete updates)
