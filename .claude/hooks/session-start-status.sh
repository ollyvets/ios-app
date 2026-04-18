#!/usr/bin/env bash
# SessionStart hook.
# Prints a quick status block at session start so Claude knows current state without re-exploring.

set -u

cd "${CLAUDE_PROJECT_DIR:-$(pwd)}" || exit 0

branch="$(git branch --show-current 2>/dev/null || echo '?')"
uncommitted="$(git status --porcelain 2>/dev/null | wc -l | tr -d ' ')"
last_commit="$(git log -1 --oneline 2>/dev/null || echo '(no commits)')"
last_commit_sha="$(git rev-parse --short HEAD 2>/dev/null || echo '')"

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

# CI + deploy status (requires gh CLI + auth)
if command -v gh >/dev/null 2>&1; then
  # Current branch's latest CI run
  if [ "$branch" != "?" ]; then
    branch_ci="$(gh run list --branch "$branch" --workflow ci.yml --limit 1 \
      --json status,conclusion,headSha \
      --jq '.[0] | select(. != null) | "\(.status)/\(.conclusion // "-")"' 2>/dev/null || true)"
    if [ -n "$branch_ci" ] && [ "$branch_ci" != "/" ]; then
      echo "Branch CI:     $branch_ci  (${branch})"
    fi
  fi

  # Latest prod deploy on main
  deploy="$(gh run list --branch main --workflow deploy.yml --limit 1 \
    --json status,conclusion,headSha \
    --jq '.[0] | select(. != null) | "\(.status)/\(.conclusion // "-") @\(.headSha[0:7])"' 2>/dev/null || true)"
  if [ -n "$deploy" ] && [ "$deploy" != "/ @" ]; then
    echo "Last prod dep: $deploy"
  fi

  # Open PRs involving this user (so resuming sessions see pending review/merge)
  open_prs="$(gh pr list --author "@me" --state open --limit 5 \
    --json number,title,headRefName \
    --jq 'map("  #\(.number) \(.title) [\(.headRefName)]") | .[]' 2>/dev/null || true)"
  if [ -n "$open_prs" ]; then
    echo "Open PRs:"
    echo "$open_prs"
  fi
fi

echo "==================================="
exit 0
