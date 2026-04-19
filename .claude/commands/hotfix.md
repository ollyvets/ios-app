---
description: Emergency path to prod — same as /ship but skips the Firebase preview smoke-test. Requires explicit YES.
---

# /hotfix

Argument: `<description>` — kebab-case, e.g., `auth-context-null-crash`.

Use when prod is broken and you cannot wait for the full preview-channel cycle. The pipeline still runs local tests + AI reviewers; only the manual preview smoke-test is skipped. This is dangerous — you're deploying without a real human verifying the change end-to-end.

## Refuse if

- Current branch is `main` — hotfixes still go through a branch.
- Working tree has uncommitted changes — commit them first.

## 1. Branch

```
git checkout -b hotfix/<description>
```

(Off `main`. Hotfix branches use the `hotfix/` prefix, not `fix/`.)

## 2. User makes the fix + commits

You implement the change. Keep it tiny and focused — one commit, one issue.

## 3. Local checks — same as /ship

```
npm run lint
npm run typecheck
npm run test
deno test supabase/functions/ --allow-all --no-check   # if any edge fn changed
npm run test:e2e
```

Any failure → stop, surface, fix.

## 4. AI reviewers — same as /ship

- Always: `code-reviewer`.
- `supabase-dba` if any `*.sql` changed.
- `edge-fn-auditor` if any `supabase/functions/**/*.ts` changed.
- `ui-reviewer` if any `*.tsx` changed.

Any `VERDICT: BLOCK` → stop, surface reasons, do not proceed.

## 5. Push + open PR + wait CI

Same as /ship step 3-4. PR title: `hotfix: <description>`.

## 6. **Critical — explicit YES required**

Before merging, confirm with user:

> **HOTFIX CONFIRMATION**: this bypasses the preview smoke-test gate. Prod will receive the change as soon as the CI + deploy workflow finishes. Type `YES` to proceed, anything else cancels.

Wait for literal `YES`. Any other response = cancel and report the PR is open for normal `/ship` instead.

## 7. Squash-merge

```
gh pr merge <N> --squash --delete-branch --subject "hotfix: <description>"
```

## 8. Post-merge

- Hotfix = prod needs this change **now**. Manually trigger the deploy workflow:
  ```
  gh workflow run deploy.yml
  ```
  Surface the run URL to the user.
- When it finishes, confirm `studio.ibride.online` returns 200 and the fix is present.
- Propose the user run `/progress-update` with a note that this was a hotfix.

## Never

- Skip local tests or reviewers.
- Merge before receiving `YES`.
- Deploy without watching the `deploy.yml` run through.
- Use `/hotfix` when `/ship` would work. The speed gain is marginal; the risk is real.
