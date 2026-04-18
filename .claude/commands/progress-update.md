---
description: Propose a new "Session N" block for PROGRESS.md based on commits since the last entry. Writes only on user confirm.
---

# /progress-update

No arguments. Updates `PROGRESS.md` with a block describing what happened in this session.

## 1. Read the current file

Open `PROGRESS.md`. Find the last `### Session N (date)` header and its date.

## 2. Gather commits since that date

```
git log --since="<last session date>" --pretty=format:"%h %s" main
```

Filter to commits the user considers shippable (i.e., not WIP). If today's session hasn't merged yet, also include the current branch's commits.

## 3. Group commits into themes

Typical theme buckets for this project:

- **Features**: new user-facing capability.
- **Infra / process**: CI, hooks, agents, skills, workflows.
- **Tests**: new test coverage.
- **Fixes**: bug fixes.
- **Docs**: documentation.
- **Cleanup / refactor**: non-user-visible improvements.

Combine adjacent commits that belong to the same feature into one bullet.

## 4. Draft the new block

Format matches existing sessions:

```markdown
### Session N+1 (YYYY-MM-DD) — <short title>

- <theme 1>: one-line summary (PR #M, PR #K).
- <theme 2>: one-line summary (PR #L).
- Known issues / debt surfaced: <anything material>.
- Next session: <what's up next — one line>.
```

Rules for the content:

- Write in past tense, concrete ("added X"), not aspirational ("working on X").
- Include PR numbers for traceability.
- Mention any changes to CLAUDE.md, hooks, or process — these affect future sessions.
- Call out **any** gotcha / constraint discovered. These don't belong in commit messages but future sessions need them.
- Keep the whole block under ~10 bullets. If longer, split into sub-sessions or be more terse.

## 5. Surface to user before writing

Show the proposed block and ask: "Write this to PROGRESS.md and update the `Last updated:` line? (y/n/edit)"

- `y` / `yes`: write.
- `n` / `no`: discard, do not modify the file.
- `edit` (or anything with text): treat the user's follow-up message as their edit; re-propose.

## 6. Write

Insert the new block immediately after the last session block. Update the top-of-file `> Last updated: YYYY-MM-DD (Session N+1)` line to match.

## 7. Commit (optional)

If the user is on `main` and the file is now dirty, ask whether to commit or leave staged. If on a feature branch, leave uncommitted — the progress update rides with the feature's commit.

## Never

- Write to `PROGRESS.md` without user confirmation.
- Invent commits that weren't made. If nothing shipped this session, say so: "No merged commits since last session — defer the update."
- Rewrite earlier session blocks. `PROGRESS.md` is append-only history.
