# Feature Workflow

Every change — feature, fix, or refactor — follows the same loop. The loop is designed so that the only manual quality step is **Stanislav smoke-tests the preview URL**; everything else is automated by tests, AI reviewers, and CI.

---

## The Loop

```
1. /feature-start <name>    ────┐
                                 │
2. Plan mode (feature-planner)  │   ← alignment before code
                                 │
3. Implement + tests            │   ← post-edit hooks: prettier, supabase-dba, edge-fn-auditor
                                 │
4. /ship                        │
      ├─ local tests            │
      ├─ AI reviewers (4)       │   ← code, ui, supabase-dba, edge-fn
      ├─ gh pr create           │
      ├─ CI (parallel jobs)     │   ← lint, typecheck, unit, edge-fn, build, e2e
      ├─ Firebase preview URL   │
      ├─ Stanislav types "ok"   │   ← ONLY MANUAL STEP
      ├─ gh pr merge --squash   │
      ├─ (main stays deployable)│   ← prod deploy is now manual; see Stage 5
      └─ /progress-update       │   ← auto session entry
                                 │
5. Done (for this PR)           │
                                 │
6. Cut a prod release when a    │
   milestone is complete:       │
      gh workflow run deploy.yml┘
         ├─ supabase db push
         ├─ supabase functions deploy --no-verify-jwt
         └─ firebase deploy --only hosting
```

---

## Stage 1 — `/feature-start <name>`

Creates:

- Branch `feature/<name>` from latest `main`.
- `docs/features/<name>.md` spec stub with user story + acceptance criteria.
- Empty `tests/e2e/<name>.spec.ts` and `tests/unit/<name>.test.ts` placeholders.
- Opens Plan mode and invokes the `feature-planner` agent with the spec.

## Stage 2 — Plan mode

`feature-planner` reads the spec, scans the codebase, and writes a plan listing:

- Files to create or modify.
- Risks + open questions.
- Test scope (which specs, which unit tests, which Edge Function tests).

You review and approve via `ExitPlanMode`. If the plan is off, iterate — this is the cheapest stage to change direction.

## Stage 2.5 — Wireframes (UI-visible features only)

For features that change or add user-visible screens, build static-HTML wireframes before writing any real code. Skip this stage for backend-only changes (schema, edge functions, CI, docs).

- Output lives at `docs/wireframes/<feature>/index.html`.
- One self-contained HTML file, no build step, project design tokens inlined from `src/app/globals.css`.
- Cover every new or changed screen plus before/after states where helpful (empty, populated, cap-reached, nav diff).
- Stanislav opens the file in a browser and approves the layouts verbally before Slice 1 starts. Iterate on the HTML — it's cheap. The wireframe file stays in the repo as a spec artifact.

## Stage 3 — Implement

- Write code in thin vertical slices (UI + Supabase + Edge Function + migrations) rather than horizontal layers.
- `test-writer` agent scaffolds tests as you go; refine them manually for edge cases.
- Post-edit hooks fire automatically:
  - `prettier` formats every saved TS/JSON/MD file.
  - `supabase-dba` auto-reviews any `supabase/migrations/*.sql` you touch.
  - `edge-fn-auditor` auto-reviews any `supabase/functions/**/*.ts` you touch.
- Commits should be small and imperative. One concern per commit. Use `git commit -m "..."` freely — squash-merge flattens history.

## Stage 4 — `/ship`

`/ship` is the blocking quality gate. It runs in this order:

1. **Local gates** (fail-fast, parallel where safe):
   - `npm run lint`
   - `npm run format:check`
   - `npx tsc --noEmit`
   - `npm run test` (vitest)
   - `npx playwright test` (against local Supabase if running, otherwise skipped with warning)
   - `deno test supabase/functions`
2. **AI reviewers** (in parallel):
   - `code-reviewer` — full diff, security, scope creep, bug risk, missing tests.
   - `ui-reviewer` — any changed `*.tsx`: design tokens, safe-area, a11y.
   - `supabase-dba` — any changed `supabase/migrations/*.sql`.
   - `edge-fn-auditor` — any changed `supabase/functions/**/*.ts`.
3. **Any BLOCK → stop.** Fix, re-run `/ship`. Overrides require `# override: <reason>` in the commit message, logged in PROGRESS.md.
4. **PR**: `gh pr create --base main --head feature/<name> --body "$(spec link + summary + test list)"`.
5. **Wait for CI green** (lint + typecheck + unit + edge-fn + build + e2e).
6. **Firebase preview URL** posted to PR; Stanislav opens it on his phone and smoke-tests.
7. **Stanislav types `ok`** in Claude Code → `gh pr merge --squash --delete-branch` runs.
8. `main` is now deployable but prod is not auto-deployed. Stage 6 cuts the actual release on demand.
9. **`/progress-update`** proposes the new session entry for `PROGRESS.md` and commits on approval.

## Stage 5 — Done (for this PR)

Nothing more. Repeat Stages 1–4 for the next slice.

## Stage 6 — Cut a prod release (manual, on demand)

Pre-MVP we batch prod deploys at feature milestones instead of on every merge.
To deploy what's on `main` to prod:

```
gh workflow run deploy.yml
```

That fires the `Deploy (production)` workflow: migrations applied, Edge Functions redeployed with `--no-verify-jwt`, Firebase Hosting updated. Concurrency group `prod-deploy` serializes them.

Flip `deploy.yml` back to `on: push` when we launch to paying salons and want continuous deployment. If the deploy breaks prod, `firebase hosting:rollback` + revert-migration PR. See `docs/RUNBOOK.md`.

---

## Agents Reference

| Agent             | Invoked by                    | Returns                                  |
| ----------------- | ----------------------------- | ---------------------------------------- |
| `feature-planner` | `/feature-start`              | Plan doc for approval                    |
| `test-writer`     | You, during implementation    | Draft tests                              |
| `code-reviewer`   | `/ship`                       | `## VERDICT: PASS` or `BLOCK: <reasons>` |
| `supabase-dba`    | `/ship` + migration edits     | Same contract                            |
| `edge-fn-auditor` | `/ship` + Edge Function edits | Same contract                            |
| `ui-reviewer`     | `/ship` + `.tsx` edits        | Same contract                            |

All agents honor a `# override: <reason>` marker in the commit message or PR body; overrides are logged in PROGRESS.md.

---

## When to skip the full loop

| Situation                                          | Use                                                                                                        |
| -------------------------------------------------- | ---------------------------------------------------------------------------------------------------------- |
| One-line typo in a label, no logic changes         | Still `/ship` — CI is cheap, AI reviewers are free, consistency matters.                                   |
| Bug or regression, known reproduction steps        | `/bug "<desc>"` — captures env + repro, writes a failing regression test first, then fix + `/ship`.        |
| Prod is down, paying salon can't log in            | `/hotfix "<desc>"` — skips preview smoke-test, keeps reviewers + tests. Requires explicit `YES` to deploy. |
| Research, spikes, throwaway branches               | Don't `/ship` — just experiment. Delete the branch when done.                                              |
| Changes to `.claude/`, `docs/`, `PROGRESS.md` only | Normal `/ship`; the pipeline no-ops on Edge Function + migration reviewers when those files are untouched. |

---

## Anti-patterns

- **Direct push to `main`** — blocked by `.claude/hooks/block-push-main.sh`. Don't try to work around it.
- **Mega-PR** — aim for <300 LOC per PR. Split if larger; the `code-reviewer` agent flags scope creep.
- **No spec** — every feature has `docs/features/<name>.md`. If you started coding without one, stop and run `/feature-start`.
- **Skipping tests because "it's obvious"** — the reviewers will BLOCK. Level-3 paranoia applies.
- **Overriding BLOCKs without a reason** — every `# override:` shows up in the audit trail.
