---
description: Start a new feature — create branch, spec stub, empty test scaffolds, then invoke feature-planner.
---

# /feature-start

Argument: `<name>` — kebab-case, e.g. `catalog-delete-confirm`.

## Steps

1. **Refuse if not on `main`** or if working tree is dirty. Ask user to commit/stash first.

2. **Create branch**: `git checkout -b feature/<name>` off current `main`.

3. **Create spec stub** at `docs/features/<name>.md` if it doesn't exist:
   ```
   # <name>

   ## Problem
   <one paragraph — what user pain this solves>

   ## Solution
   <bullet list of UI/behavioural changes>

   ## Out of scope
   <what we are explicitly not doing>

   ## Test scope
   <what must be tested>
   ```
   If the spec already exists, keep it and note this.

4. **Create empty test scaffolds** (only if they don't already exist):
   - `tests/e2e/<name>.spec.ts` — skeleton `test.describe("<name>", () => { /* TODO */ })`
   - `tests/unit/<name>.test.ts` — skeleton `describe("<name>", () => { /* TODO */ })`

5. **Invoke `feature-planner` agent** with the feature name. Pass through its plan output to the user.

6. **Enter Plan mode** (ExitPlanMode is called when user approves — do not exit without their signal).

## Do not

- Start implementing in this skill. `/feature-start` only scaffolds + plans.
- Commit the scaffolds yet — they go in with the implementation commit.
