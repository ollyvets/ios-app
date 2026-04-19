---
description: Start a bug fix — capture environment + repro, create fix branch, scaffold a failing regression test, then implement + /ship.
---

# /bug

Argument: `<short-description>` — kebab-case, e.g. `catalog-silent-upload-error`.

## When to use this vs `/feature-start`

- `/bug` for regressions, broken flows, or user-visible issues where the goal is to restore expected behavior.
- `/feature-start` for new capabilities or intentional behavior changes.
- If the scope grows during investigation (e.g. the bug requires a schema change or new surface area), promote to `/feature-start` — don't quietly let a bug-fix PR become a feature PR.

## Refuse if

- Not currently on `main` — the skill branches off `main` in step 2. If you're on another branch, switch first.
- Working tree is dirty — commit or stash first.
- No `<description>` argument — ask the user for one rather than inventing.

## 1. Gather facts BEFORE branching

Surface specific questions to the user and wait for answers. A half-populated bug spec is dead weight. Minimum required facts:

- **Environment**: prod / staging / a specific preview URL / local. Include the commit SHA on that env if known.
- **Steps to reproduce**: numbered, minimal, deterministic.
- **Expected vs actual**: one sentence each.
- **Console / network errors**: anything red in browser DevTools, failed requests, server logs.
- **Frequency**: every time / intermittent / first occurrence.

If the user can't answer some of these, say so explicitly in the spec ("unknown — only observed once") rather than fabricating.

## 2. Create branch + spec

```
git checkout -b fix/<slug>
```

Write `docs/bugs/<slug>.md`:

```
# <slug>

## Environment
<prod | staging | preview PR #N | local> — <URL> — commit <sha-if-known>

## Steps to reproduce
1. ...
2. ...
3. ...

## Expected behavior
<one sentence>

## Actual behavior
<one sentence>

## Console / network errors
```
<paste exactly; "none observed" is a valid answer>
```

## Hypothesized root cause
<short paragraph; link to file:line if you've already narrowed it down>

## Scope of the fix
- [ ] Regression test that fails on main before the fix
- [ ] Minimal fix to the underlying cause (not the symptom)
- [ ] Data-integrity cleanup if the bug corrupted state (note: often skipped pre-MVP)
- [ ] No surrounding refactors
```

## 3. Write the regression test FIRST

Test-driven fix. Pick the layer that catches the bug closest to its source:

- UI / flow bug → `tests/e2e/<slug>.spec.ts`
- Pure-logic / component bug → `tests/unit/<slug>.test.ts`
- Edge-fn bug → add a case to `supabase/functions/<fn>/test.ts`
- DB / RLS bug → add a case to a Deno test that exercises the policy via the edge fn

Run the test against the current branch tip *before* you make any code changes (equivalent to running it on `main`). **It must fail.** If it passes, either:

- The bug is already fixed — close the branch and ask the user when it last reproduced.
- The test doesn't actually exercise the buggy path — rewrite it.

Never proceed to "fix" a bug without a test that demonstrates the original problem.

## 4. Implement the fix

- Keep it minimal. One bug, one PR.
- Fix the root cause, not the symptom. If the symptom keeps coming back via other paths, the cause is further up.
- If the fix uncovers additional bugs, capture each as its own `fix/<other-slug>` branch. Don't pile them in.
- Re-run the regression test — it must now pass.

## 5. Optional: root-cause research agent

For bugs where you don't already know the cause, spawn an inline research agent:

```
Agent({
  subagent_type: "general-purpose",
  description: "Root-cause the <slug> bug",
  prompt: "<paste docs/bugs/<slug>.md + any relevant file paths>. Rank the top 3 hypotheses by likelihood; for each, describe the single check or test that would confirm or refute it. Report in under 250 words."
})
```

This is cheaper than debugging by guessing. Skip if you already have a strong hypothesis.

## 6. Ship via `/ship`

Standard flow. In the PR body, link `docs/bugs/<slug>.md` and the regression-test file path so reviewers can read the context inline. `code-reviewer` is always invoked; `ui-reviewer` / `supabase-dba` / `edge-fn-auditor` on matching file changes per the usual rules.

## Do not

- Skip the regression test. "Obvious" bugs come back.
- Fold a refactor, a drive-by cleanup, or an adjacent improvement into the fix PR.
- Merge without linking `docs/bugs/<slug>.md` in the PR.
- Ship a fix whose regression test passes on `main`. That test is lying.
