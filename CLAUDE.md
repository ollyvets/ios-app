# Bridal Studio — Project Instructions

## What is this

**Bridal Studio** — AI Fitting Suite PWA for bridal salons (B2B).
Salon staff upload dress photos, select bride photo from gallery, generate AI try-on images, manage fitting history.
Separate MVP from iBride main app.

## Team

Same as iBride: Oleg Bovkun (CEO), Victoria Sitnik (Co-founder), Stanislav Zayarsky (dev), Ivan (dev)

## Stack

| Component  | Technology                                                           |
| ---------- | -------------------------------------------------------------------- |
| Frontend   | Next.js 16 (App Router) + React 19 + TypeScript + Tailwind CSS v4    |
| Backend    | Supabase (new project, PostgreSQL + Auth + Edge Functions + Storage) |
| Try-on API | Fashn.ai (same API key as iBride)                                    |
| Icons      | Lucide React                                                         |
| PWA        | Manual service worker + manifest.json                                |
| Hosting    | Firebase Hosting (static export, site `ibride-salon`)                |
| URL        | studio.ibride.online                                                 |
| Language   | EN only                                                              |

## Design

- Wireframe-based design tokens in `src/app/globals.css`
- Accent: `#C9847F`, Background: `#FAF9F7`, Surface: `#FFFFFF`
- iPhone-first PWA, standalone mode
- Font: SF Pro Display (system font stack)

## Spec & Wireframes

- Original spec: `/Users/work/Downloads/bridal_salon_ai_tryon_mvp_spec_v2 (1).md`
- Original wireframe: `/Users/work/Downloads/Bridal Studio – AI Fitting Suite Wireframe.mhtml`

## Commands

```
npm run dev         # Local development
npm run build       # Production build (static export to out/)
npm run lint        # ESLint
npm run test        # Vitest unit tests
npm run test:e2e    # Playwright E2E (requires `npx supabase start` first)
# Local single-spec run (matches CI — needs build because next dev can't serve dynamic routes under output: "export"):
#   CI=1 NEXT_PUBLIC_SUPABASE_URL=<staging> NEXT_PUBLIC_SUPABASE_ANON_KEY=<staging> \
#     STAGING_TEST_USER_EMAIL=staging@bridal.test STAGING_TEST_USER_PASSWORD=<from .env.staging.local> \
#     npx playwright test <spec-name>.spec.ts --reporter=list
npm run format      # Prettier write
make ship           # Run /ship flow (reviewers + PR + deploy)
```

## Feature Workflow

Every change goes through `/feature-start <name>` → Plan mode → implement → `/ship`.
`/ship` runs: local tests → AI reviewers → PR → CI → Firebase preview → manual smoke-test approval → squash-merge → auto-deploy. Never push directly to `main`. Full details in `docs/FEATURE_WORKFLOW.md`.

## Project Structure

```
src/
├── app/
│   ├── (auth)/         # Login, Demo PIN (unauthenticated)
│   │   ├── login/
│   │   └── demo/
│   ├── (app)/          # Authenticated app with bottom nav
│   │   ├── home/
│   │   ├── catalog/
│   │   ├── tryon/
│   │   ├── fittings/
│   │   │   ├── [id]/
│   │   │   └── processing/
│   │   └── settings/
│   ├── layout.tsx      # Root layout (Providers + PWA)
│   ├── providers.tsx   # AuthProvider wrapper
│   └── globals.css     # Design tokens + animations
├── components/
│   ├── ui/             # Button, Modal, TopBar
│   ├── bottom-nav.tsx
│   └── sw-register.tsx
├── lib/
│   ├── supabase.ts     # Supabase client
│   ├── auth-context.tsx # Auth state (login + demo PIN)
│   └── types/
│       └── database.ts # TypeScript types for all tables
└── hooks/
```

## Rules

- Same as iBride: confidential, no hardcoded secrets, RLS with tables
- EN only (no i18n needed)

## Gotchas (landmines — read before touching related code)

These are decisions that caused the most lost hours and are not obvious from the code alone.

1. **Edge Functions deploy with `--no-verify-jwt`.** The Supabase project uses ES256 (asymmetric) JWTs, which the Edge Function gateway's HS256 check rejects. Auth is handled _inside_ each function via `supabase.auth.getUser(token)`. Never deploy without the flag.
2. **No `deleted_at IS NULL` in RLS policies.** PostgreSQL requires updated rows to still pass the SELECT policy — which breaks soft-deletes. Soft-delete filtering happens in app queries, not RLS. Applies to `dresses` and `fittings`.
3. **All 3 storage buckets are private.** Always use `supabase.storage.from(bucket).createSignedUrl(path, 3600)`. Never `getPublicUrl`. Buckets: `dresses`, `bride-photos`, `fitting-results`.
4. **Credit model is direct, not RPC-based.** Read/write `salon_profiles.tryons_limit` and `salon_profiles.tryons_used` directly. The `credit_transactions` table and credit RPCs exist in schema but are unused — don't call them.
5. **Static export, no middleware, no SSR.** `next.config.ts` has `output: "export"`. Auth is guarded per-layout via `useEffect`. Firebase rewrites map `/fittings/[id]` to `fittings/_/index.html` and the page reads the ID from `window.location`.
6. **`sessionStorage` bridges `tryon` → `fittings/[id]`.** The tryon Generate handler stamps `fitting_origin="bride"` so the fitting-details back button lands on the bride. `demo_pin` key persists the demo session across refreshes.
7. **Try-on is server-driven.** `generate-fitting` creates the fitting + submits all FASHN jobs (batched 5-parallel) before returning. The browser routes straight to `/fittings/[id]/`, which polls `poll-tryon` every 5s while status=processing. The reconcile cron (`cron-reconcile-fittings`, every 20s) is the server-side safety net if no browser is open. Fittings timing out past 10 min are marked failed + credits refunded.
8. **CORS allow list is hardcoded** in `supabase/functions/_shared/cors.ts`. New hosting URLs must be added there or requests fail silently with CORS errors.
9. **Never run `supabase db push` directly.** Use `npm run db:push` — the wrapper (`scripts/supabase-db-push.mjs`) refuses if `supabase/.temp/project-ref` points at a known prod ref. Prod migrations ship through `.github/workflows/deploy.yml`, which sets the ref explicitly. 2026-04-19 incident: a stale `.temp/project-ref` aimed raw `db push` at prod, landing migrations 007–009 there unintentionally.
