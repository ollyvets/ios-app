<!-- BEGIN:nextjs-agent-rules -->

# This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` before writing any code. Heed deprecation notices.

<!-- END:nextjs-agent-rules -->

# Bridal Studio — Agent Rules

## Before you write code

- Read `CLAUDE.md` for stack, design tokens, and the **Gotchas** section. Most bugs this project has shipped were violations of that list.
- Read `PROGRESS.md` for the latest session state. Append a new session entry when the task is done (handled by `/progress-update`).
- Read the spec in `docs/features/<name>.md` if it exists. A feature without a spec should be created via `/feature-start`.

## Local dev

```bash
make dev                  # next dev
npx supabase start        # local Supabase (Postgres + functions + storage)
npm run test              # vitest unit
npm run test:e2e          # playwright E2E against local Supabase
npx playwright test --ui  # interactive E2E debugging
```

## Branching & commits

- **Never commit to `main` directly.** Hook enforces this for `git push origin main`.
- Branch names: `feature/<slug>`, `fix/<slug>`, `refactor/<slug>`.
- Commit messages: imperative mood, single concern per commit. Multi-concern work splits into multiple commits on the same branch.
- PRs use squash-merge; branch auto-deletes on merge.
- PR body must link to `docs/features/<name>.md` (the spec).

## Shipping

- **Never** `gh pr merge` by hand — always via `/ship`.
- `/ship` runs: lint → typecheck → vitest → playwright → deno tests → 4 AI reviewers (code, ui, supabase-dba, edge-fn-auditor) → PR creation → CI wait → preview URL → wait for user `ok` → squash-merge → deploy.
- If any reviewer returns `## VERDICT: BLOCK`, fix and re-run `/ship`. Do not override without adding `# override: <reason>` to the commit message.
- Hotfixes use `/hotfix "<desc>"` which skips the preview smoke-test but keeps reviewers + tests.

## Edge Functions

- Deploy with: `supabase functions deploy <name> --no-verify-jwt` (see `CLAUDE.md` Gotcha #1).
- Set secrets with: `supabase secrets set FASHN_API_KEY=… SERVICE_ROLE_KEY=…` (no `SUPABASE_` prefix; the gateway reserves that namespace).
- Shape of every new function: auth via `getUser()`, CORS via `_shared/cors.ts`, envelope `{ ok: boolean, data?, error? }`, refund credits on any failure after reservation.
- Always add a `supabase/functions/<name>/test.ts` (Deno test runner). See existing `validate-demo-pin/test.ts` as template.

## Migrations

- File pattern: `supabase/migrations/NNN_<slug>.sql`. Always up-only; destructive changes need explicit approval from user.
- **No `deleted_at IS NULL` in RLS policies** (see Gotcha #2).
- Auto-reviewed by `supabase-dba` agent on edit.

## Tests — Level 3 (paranoid)

- Every PR must have at least one new test per new feature or bug fix. Reviewers enforce this.
- E2E uses Playwright against local Supabase + `FASHN_MOCK=1` Edge Functions (no real FASHN credits burned in tests).
- Visual regression: `.png` baselines committed to repo; a UI change must update them in the same PR.
- Accessibility: `@axe-core/playwright` assertions inline in every E2E test.

## Secrets

- Never read `.env*` files. They are in the deny list.
- Never hardcode keys. Use `process.env.NEXT_PUBLIC_*` (client) or Supabase secrets (server).
- Full list of env vars: `.env.example`.
