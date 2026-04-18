#!/usr/bin/env bash
# SessionStart hook.
# Prints a quick status block at session start so Claude knows current state without re-exploring.

set -u

cd "${CLAUDE_PROJECT_DIR:-$(pwd)}" || exit 0

branch="$(git branch --show-current 2>/dev/null || echo '?')"
uncommitted="$(git status --porcelain 2>/dev/null | wc -l | tr -d ' ')"
last_commit="$(git log -1 --oneline 2>/dev/null || echo '(no commits)')"

echo "=== Bridal Studio session start ==="
echo "Branch:        $branch"
echo "Uncommitted:   $uncommitted file(s)"
echo "Last commit:   $last_commit"

# Last PROGRESS.md session header (if any)
if [ -f PROGRESS.md ]; then
  last_session="$(grep -E '^### Session [0-9]+' PROGRESS.md | tail -n 1 || true)"
  if [ -n "$last_session" ]; then
    echo "Last session:  $last_session"
  fi
fi

# CI status of last commit on main, if gh is available and authed
if command -v gh >/dev/null 2>&1; then
  ci="$(gh run list --branch main --limit 1 --json status,conclusion --jq '.[0] | "\(.status)/\(.conclusion // "?")"' 2>/dev/null || true)"
  if [ -n "$ci" ] && [ "$ci" != "null/null" ]; then
    echo "Last main CI:  $ci"
  fi
fi

echo "==================================="
exit 0
