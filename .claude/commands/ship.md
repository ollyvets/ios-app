---
description: Ship a feature branch — local checks, AI reviews, PR, CI, preview, manual smoke-test, merge, auto-deploy.
---

# /ship

The blocking-review + merge pipeline. Never use `gh pr merge` manually outside this skill.

## Refuse if

- Current branch is `main` — nothing to ship.
- Working tree is dirty — ask user to commit or stash.
- No commits ahead of `origin/main` — nothing to ship.

## 1. Local checks (fail fast — exit on any failure)

```
npm run lint
npm run typecheck  # or: npx tsc --noEmit
npm run test        # vitest
deno test supabase/functions/  # if any edge fn changed
npm run test:e2e    # requires local supabase start OR env pointed at staging
```

Report which steps ran and which passed. If any fails, stop and surface the error.

## 2. AI reviewers (parallel where independent)

Based on the diff, invoke the minimum set:

- **Always**: `code-reviewer` (reads full diff).
- **If any `supabase/migrations/*.sql` changed**: `supabase-dba`.
- **If any `supabase/functions/**/*.ts` changed**: `edge-fn-auditor`.
- **If any `*.tsx` changed**: `ui-reviewer`.

Parse each reviewer's trailing `## VERDICT: PASS` or `## VERDICT: BLOCK` line.

**If any reviewer returns BLOCK**, stop the pipeline and surface all blocking reasons to the user. Do not open a PR. Fix the issues (or push back with justification) then re-run `/ship`.

## 3. Push + open PR

```
git push -u origin HEAD
gh pr create --fill --base main
```

PR title = last commit subject; body auto-generated from commits.

## 4. Wait for CI

Poll `gh pr checks` until every check is complete. If any check fails, stop and surface logs from `gh run view --log-failed`. Do not proceed to merge.

## 5. Preview URL + user smoke-test

When CI is green, the `deploy-preview.yml` workflow has posted a Firebase preview URL as a sticky comment. Before surfacing it to the user, reset the staging salon's data so they smoke-test against a clean slate — CI's own E2E runs pollute the shared `staging@bridal.test` account otherwise.

```
set -a; source .env.staging.local; set +a; npm run reset:staging -- --yes
```

If the reset fails (missing env vars on your machine, network blip), surface the failure but continue to step (5b) — pollution is a papercut, not a blocker. See `.claude/commands/reset-staging.md` for the standalone skill.

### 5b. Surface the preview URL

Fetch it via:

```
gh pr view <N> --json comments -q '.comments[] | select(.body | contains("web.app")) | .body' | tail -1
```

Surface the URL to the user. **Wait for the user to reply with `ok`** (or an equivalent approval). Do not proceed on silence. Do not proceed on "looks good but fix X" — if there's any fix, return to step 1 after they push the fix commit.

## 6. Squash-merge

```
gh pr merge <N> --squash --delete-branch --subject "<concise subject>"
```

Title = the feature name + a short clause. Body = auto from PR.

## 7. Post-merge

- Fetch + checkout main: `git checkout main && git pull --ff-only`.
- Delete local feature branch: `git branch -D feature/<name>` (safe after squash).
- Confirm `deploy.yml` (Week 4) kicked off and is green.
- Prompt user to run `/progress-update` to log the session.

## Never

- Skip local checks.
- Skip any reviewer.
- `gh pr merge` before the user replies `ok`.
- Push directly to `main` — the pre-push hook blocks it anyway, but don't try.
- Bypass CI with `--admin` or branch-protection overrides.
