# Runbook

Operational playbook for Bridal Studio. Every runbook entry has: **symptom → diagnosis → fix → verify**.

---

## Environments

| Env     | Supabase project          | Firebase site                   | URL                                  | FASHN          |
| ------- | ------------------------- | ------------------------------- | ------------------------------------ | -------------- |
| Local   | `supabase start` (docker) | —                               | http://localhost:3000                | `FASHN_MOCK=1` |
| Staging | `bridal-studio-staging`   | Firebase preview channel per PR | `https://ibride-salon--pr-N.web.app` | `FASHN_MOCK=1` |
| Prod    | `adbhriravniuvmplwmjp`    | `ibride-salon`                  | https://studio.ibride.online         | Real FASHN     |

---

## First-time setup (USER — do these once)

Week 1 infrastructure requires the following **manual steps** that the AI cannot do for you:

### 1. Create staging Supabase project

1. Go to https://supabase.com/dashboard/projects.
2. Click "New project", name it `bridal-studio-staging`, free tier, same region as prod.
3. Once created, note the project ref (e.g., `abc123xyz`) and anon key from Settings → API.

### 2. Apply migrations + seed staging

```bash
# From project root, logged in to Supabase CLI (supabase login).
export SUPABASE_STAGING_REF=<your-staging-ref>
npx supabase link --project-ref $SUPABASE_STAGING_REF
npx supabase db push
# Seed:
psql "$(npx supabase status --project-ref $SUPABASE_STAGING_REF -o json | jq -r .DB_URL)" \
  -f tests/fixtures/seed.sql
```

### 3. Set staging Edge Function secrets

```bash
npx supabase secrets set --project-ref $SUPABASE_STAGING_REF \
  FASHN_API_KEY=dummy-never-called \
  SERVICE_ROLE_KEY=<staging-service-role-key> \
  FASHN_MOCK=1
npx supabase functions deploy --project-ref $SUPABASE_STAGING_REF --no-verify-jwt
```

### 4. Add GitHub Actions repository secrets

Repo → Settings → Secrets and variables → Actions:

| Secret                         | Source                                                                    | Used by                              |
| ------------------------------ | ------------------------------------------------------------------------- | ------------------------------------ |
| `STAGING_SUPABASE_URL`         | Staging project → API settings                                            | `ci.yml` (e2e), `deploy-preview.yml` |
| `STAGING_SUPABASE_ANON_KEY`    | Staging project → API settings                                            | `ci.yml` (e2e), `deploy-preview.yml` |
| `PROD_SUPABASE_URL`            | Prod project → API settings                                               | `deploy.yml` (Week 4)                |
| `PROD_SUPABASE_ANON_KEY`       | Prod project → API settings                                               | `deploy.yml` (Week 4)                |
| `SUPABASE_ACCESS_TOKEN`        | https://supabase.com/dashboard/account/tokens                             | `deploy.yml` (Week 4)                |
| `FIREBASE_SERVICE_ACCOUNT_KEY` | Firebase console → Project settings → Service accounts → Generate new key | `deploy-preview.yml`, `deploy.yml`   |

### 5. Enable branch protection on `main`

Repo → Settings → Branches → Add rule for `main`:

- ✅ Require status checks to pass before merging
- Required checks: `lint`, `typecheck`, `unit`, `edge-fn-test`, `build`, `e2e`
- ✅ Require linear history (matches squash-merge strategy)
- ✅ Do not allow bypassing the above settings

---

## Common operations

### Rollback prod deploy

**Symptom**: main deployed a broken change.
**Fix**:

```bash
firebase hosting:rollback --project ibride-app --site ibride-salon
```

Then open a revert PR for the breaking commit and ship through normal `/ship` flow.

### Reset staging Supabase to clean seed

**Symptom**: staging data polluted by test runs.

**Preferred fix — clear one salon only (keeps schema, auth users, and every other salon intact):**

```bash
set -a; source .env.staging.local; set +a
npm run reset:staging                # dry-run; shows counts
npm run reset:staging -- --yes       # apply
# --email=<addr> to target a non-default salon
```

This is also invoked automatically by `/ship` between CI-green and preview smoke-test so you don't need to think about it. Script: `scripts/reset-staging-data.mjs`. Refuses against any known prod project ref.

**Nuclear option — schema + data reset (rare; forces re-running migrations):**

```bash
npx supabase db reset --project-ref $SUPABASE_STAGING_REF --linked
psql "$STAGING_DB_URL" -f tests/fixtures/seed.sql
```

Note: `supabase db reset` is denied by project hooks for local safety; use it explicitly with `--project-ref` only for staging.

### Rotate FASHN API key

1. Generate new key in FASHN dashboard.
2. `npx supabase secrets set --project-ref <prod-ref> FASHN_API_KEY=<new>`
3. No redeploy needed — secret is picked up on next cold start; warm functions refresh within ~60s.

### Add a new Edge Function

```
/edge-fn-new <name>
```

Scaffolds `supabase/functions/<name>/index.ts` + `test.ts`, invokes `edge-fn-auditor`, enters Plan mode.
Remember: always deploy with `--no-verify-jwt` (Gotcha #1 in CLAUDE.md).

### Add a new migration

```
/migration-new <description>
```

Creates `supabase/migrations/NNN_<slug>.sql` with template. `supabase-dba` auto-reviews.
Remember: no `deleted_at IS NULL` in RLS (Gotcha #2).

### Debugging a flaky Playwright test

1. Run with `--ui` locally: `npx playwright test --ui`.
2. Check `playwright-report/` artifact on the failed CI run.
3. If flakiness is timing-related, add `await page.waitForLoadState("networkidle")` before the problematic assertion.
4. If flakiness is network-related, check `tests/helpers/fashn-mock.ts` handlers are bound before navigation.

### CI is green locally but red in GitHub

Most common causes:

1. **Env var missing** — confirm the job declares every `NEXT_PUBLIC_*` it needs.
2. **Playwright browser cache miss** — usually self-heals on the next run.
3. **Staging Supabase down** — check https://status.supabase.com.
4. **Format check vs prettier version mismatch** — `npm ci` should pin; if it drifts, commit `package-lock.json`.

---

## Emergency contacts & escalation

| Area                          | Who                               |
| ----------------------------- | --------------------------------- |
| Supabase project access       | Stanislav (owner)                 |
| FASHN account                 | Shared with iBride team           |
| Firebase project `ibride-app` | Stanislav (owner), Oleg (billing) |
| Paying salon support          | support email in settings page    |

---

## Known issues

- `poll-tryon` Edge Function exists but is unused — full pipeline runs in `process-image`. Tracked for cleanup.
- Visual regression baselines are generated on the developer's machine (macOS chromium); CI may produce slightly different pixels on Linux. If this becomes a problem, move baseline generation into CI itself (Week 3 if needed).
- `FASHN_MOCK=1` in staging means preview URLs show synthetic images, not real FASHN results — this is intentional so we don't burn real credits on test flows.
