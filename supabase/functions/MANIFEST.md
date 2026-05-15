# Edge Function Manifest

All functions deploy with `--no-verify-jwt` (Gotcha #1: project uses ES256 JWTs
incompatible with the gateway's HS256 check). Each function therefore enforces
its own auth gate — this manifest documents which gate each one uses.

If you add a new function, add an entry here. CI should fail if a directory
under `supabase/functions/` has no manifest entry.

| Function                  | Classification     | Auth gate                                                                                                                          | Caller                                     |
| ------------------------- | ------------------ | ---------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------ |
| `generate-fitting`        | prod               | User JWT (`auth.getUser()` + `user.id === salon_id` check) OR demo-pin lookup                                                      | Browser, salon staff                       |
| `tryon-openai-worker`     | prod               | Shared secret (`x-worker-secret` matches `TRYON_WORKER_SECRET`)                                                                    | Internal — invoked by `generate-fitting`   |
| `poll-tryon`              | prod               | Dual-mode: user JWT (`auth.getUser()` + `user.id === salon_id`) OR shared secret (`x-internal-secret` matches `POLL_TRYON_SECRET`) | Browser polling, `cron-reconcile-fittings` |
| `cron-reconcile-fittings` | prod               | Shared secret (`x-reconcile-secret` matches `RECONCILE_CRON_SECRET`)                                                               | pg_cron via pg_net (migration 013)         |
| `validate-demo-pin`       | prod               | Public — accepts unauthenticated PIN; mints session for valid PINs. **TODO**: rate limit (audit finding #6).                       | Browser, demo flow                         |
| `admin-create-salon`      | prod               | User JWT + `is_admin()` RPC                                                                                                        | Admin UI                                   |
| `admin-update-salon`      | prod               | User JWT + `is_admin()` RPC                                                                                                        | Admin UI (top-up button)                   |
| `admin-suspend-salon`     | prod               | User JWT + `is_admin()` RPC                                                                                                        | Admin UI                                   |
| `tryon-openai-test`       | prod (admin-debug) | User JWT + `is_admin()` RPC                                                                                                        | Admin UI (`/admin/tryon-test`)             |

## Notes

- **Public functions** (`validate-demo-pin`) accept unauthenticated callers by
  design. Any other "public" function would be a bug — see audit slice 1
  (2026-05-09) for the `submit-tryon` / `process-image` removal.
- **Shared-secret functions** (`tryon-openai-worker`, `cron-reconcile-fittings`)
  are internal-only. The secret rotates via Supabase project secrets; the
  matching value lives in pg-vault (`reconcile_cron_secret`) for the cron, or
  in env for `tryon-openai-worker`.
- **`poll-tryon` is dual-mode.** Browser callers (the fitting-details page
  polling every 5s while a fitting is processing) authenticate via the user's
  Supabase session — the function verifies `user.id === salon_id`. The cron
  (`cron-reconcile-fittings`) authenticates via `POLL_TRYON_SECRET` so it can
  poll on behalf of any salon without a user JWT.

## Required env / secrets

| Secret                  | Set on        | Used by                                                                                                                                     |
| ----------------------- | ------------- | ------------------------------------------------------------------------------------------------------------------------------------------- |
| `OPENAI_API_KEY`        | prod, staging | `tryon-openai-worker`, `tryon-openai-test`                                                                                                  |
| `TRYON_WORKER_SECRET`   | prod, staging | `generate-fitting` → `tryon-openai-worker`                                                                                                  |
| `RECONCILE_CRON_SECRET` | prod, staging | pg_cron → `cron-reconcile-fittings`                                                                                                         |
| `POLL_TRYON_SECRET`     | prod, staging | `cron-reconcile-fittings` → `poll-tryon`                                                                                                    |
| `FASHN_API_KEY`         | prod, staging | `tryon-openai-worker` (fallback when gpt-image-2 returns `moderation_blocked`); legacy: `generate-fitting` (only if `TRYON_PROVIDER=fashn`) |
| `TRYON_PROVIDER`        | prod, staging | `generate-fitting` (must be `openai`)                                                                                                       |

- **User-JWT + admin** functions (`admin-*`, `tryon-openai-test`) check the
  caller's `auth.uid()` against the `admins` table via the `is_admin()`
  SECURITY DEFINER RPC.
