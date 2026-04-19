---
description: Reset all data for the staging test salon so smoke-tests start from a clean slate.
---

# /reset-staging

Wipes every `dresses` / `brides` / `bride_photos` / `fittings` / `fitting_images` / `credit_transactions` row + every storage object under `{salon_id}/**` for the staging salon. The auth user and `salon_profiles` row are preserved; `tryons_used` is reset to 0.

## When to use

- Before a manual smoke-test if CI has been piling up pollution on `staging@bridal.test`.
- On demand if a test flake left garbage behind.
- `/ship` invokes this automatically between CI-green and surfacing the preview URL — so usually you don't need it.

## Refuse if

- User hasn't explicitly authorized a prod-adjacent destructive action in this session. The script itself refuses against any known prod project ref, but verify the target URL before running.

## Steps

1. **Dry-run first** — always. Show the user how many rows + files would go.
   ```
   set -a; source .env.staging.local; set +a; npm run reset:staging
   ```
   Surface the output. Output is deterministic; nothing is deleted.

2. **Apply** — once counts look right:
   ```
   set -a; source .env.staging.local; set +a; npm run reset:staging -- --yes
   ```

3. **Optional overrides**
   - `--email=<addr>` — reset a different salon (default `staging@bridal.test`).

## Never

- Run against a URL that looks like prod. The script refuses `adbhriravniuvmplwmjp`, but a clean second pair of eyes helps.
- Skip the dry-run on a salon you haven't reset recently.
- Commit `.env.staging.local` or echo its values. Secrets stay opaque.
