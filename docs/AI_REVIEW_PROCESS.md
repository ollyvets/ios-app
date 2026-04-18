# AI Review Process

Bridal Studio has no human code review. Six subagents + a mandatory manual smoke-test are the quality gate. This doc describes the contract.

## Why

Solo dev, limited reviewer bandwidth. The tradeoff: review costs $0/mo, runs in seconds, and gets deterministic depth (every PR, every rule, every file) at the cost of creative pushback a senior human would provide. Manual smoke-testing via a Firebase preview URL is the only human step.

## The reviewers

Defined in `.claude/agents/*.md`. Each has a scoped job and — for review agents — a strict PASS/BLOCK output contract.

| Agent             | Runs on                             | Model  | Gate? |
| ----------------- | ----------------------------------- | ------ | ----- |
| `feature-planner` | `/feature-start` invocation         | opus   | No    |
| `test-writer`     | On request inside a feature branch  | sonnet | No    |
| `code-reviewer`   | Every `/ship` (whole diff)          | opus   | Yes   |
| `supabase-dba`    | Every `/ship` where `*.sql` changed | sonnet | Yes   |
| `edge-fn-auditor` | Every `/ship` where edge fn changed | sonnet | Yes   |
| `ui-reviewer`     | Every `/ship` where `*.tsx` changed | sonnet | Yes   |

## PASS / BLOCK contract

Every review agent must end its response with exactly one of:

```
## VERDICT: PASS
```

or

```
## VERDICT: BLOCK

<numbered list of blocking reasons, each with file:line and a one-sentence fix>
```

`/ship` greps for the VERDICT line and halts the pipeline on any BLOCK.

## How `/ship` uses the reviewers

1. Local tests run first (cheapest check, fail fast).
2. Reviewers run in parallel on the diff against `origin/main`.
3. If any reviewer returns BLOCK, surface _all_ blocking reasons and stop. Do not proceed to PR.
4. Only after all invoked reviewers PASS does `/ship` push the branch and open a PR.

This happens **inside the Claude Code session before `gh pr create`**, not in GitHub Actions. Free, fast, deterministic. The tradeoff: a future Claude could be instructed to skip the reviewers. The guard against this is `/ship` itself — if the skill is followed, the reviewers are blocking.

## Manual smoke-test

After CI is green and Firebase posts a preview URL on the PR:

1. Open the URL on phone.
2. Exercise the golden path for the feature — not just the test cases.
3. Reply `ok` in the session. `/ship` waits on this signal before merging.

Any bug found = push a fix commit and re-run `/ship` from step 1.

## When to add a reviewer

- A recurring class of bug shows up that no existing reviewer catches.
- A new subsystem is added (e.g., payments) that deserves focused review.

Add an agent file in `.claude/agents/`, update this doc, and update `/ship` to invoke it when relevant files change.

## When to override a BLOCK

Rarely. If a reviewer returns BLOCK on something you believe is a false positive:

1. **Fix first** if possible — usually the agent is pointing at a real issue.
2. If certain it's wrong, tighten the agent's prompt so it doesn't fire again.
3. Only then re-run `/ship`.

Do not add ad-hoc overrides to `/ship`. The contract stays strict.
