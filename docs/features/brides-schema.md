# brides-schema (Slice 1 of Brides feature)

## Problem

Salons have no way to manage brides as named entities — today `fittings` carry only a loose `bride_photo_path` string, every try-on requires a fresh upload, and there is no way to see past try-ons for a specific bride. Slice 1 lays the foundation: schema, types, and edge-function contract. No UI yet.

## Solution (this slice only)

- New migration `005_brides.sql` introducing:
  - `brides` table (id, salon_id FK, name, optional phone, timestamps, deleted_at)
  - `bride_photos` table (id, bride_id FK, image_path, timestamps, deleted_at)
  - RLS policies on both, mirroring the `dresses` pattern (`salon_id = auth.uid()`)
  - `enforce_bride_photo_cap()` trigger — max 3 active photos per bride
  - `TRUNCATE fitting_images, fittings` (pre-MVP wipe, no real data)
  - `fittings.bride_id uuid NOT NULL REFERENCES brides(id)` + index
- TypeScript types in `src/lib/types/database.ts` for `Bride`, `BridePhoto`, updated `Fitting`.
- `supabase/functions/generate-fitting/index.ts` now requires `bride_id` in request body, validates ownership against `brides` table via service client, still writes `bride_photo_path` snapshot.
- Deno tests for the new `bride_id` behaviour in `generate-fitting`.

## Out of scope (later slices)

- Any UI: brides list, detail, photo gallery, inline try-on, nav swap, fitting-detail-with-bride-name, demo auto-bride.
- `/tryon` top-level page deletion (Slice 4).
- `bottom-nav.tsx` swap (Slice 5).
- Demo flow (Slice 6).

## Test scope

- **Deno** (`supabase/functions/generate-fitting/test.ts`): add cases for
  - happy path with valid `bride_id`
  - missing `bride_id` → 400
  - `bride_id` belonging to a different salon → 403/404
  - soft-deleted bride rejected
  - soft-deleted photo still usable (because `bride_photo_path` is a snapshot string)
- **Unit** / **E2E**: no new coverage in this slice — covered in Slice 2+ when UI exists.
- **Migration safety**: reviewer subagent `supabase-dba` is the gate; manual review of the TRUNCATE step on staging before merge.

## Reference

- Full 6-slice plan: see conversation history on 2026-04-19 (branch `feature/brides-schema`).
- Wireframes: `docs/wireframes/brides/index.html` (approved 2026-04-19).
- Gotchas that apply: #1 (--no-verify-jwt), #2 (no deleted_at in RLS), #3 (all buckets private).
