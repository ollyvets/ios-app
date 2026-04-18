#!/usr/bin/env bash
# PreToolUse hook for Bash.
# Blocks `git push` to main/master to enforce PR flow.
# Returns non-zero to block the tool call.

set -u

payload="$(cat || true)"
cmd="$(printf '%s' "$payload" | python3 -c 'import json,sys
try:
    d = json.load(sys.stdin)
    ti = d.get("tool_input", {}) or {}
    print(ti.get("command", ""))
except Exception:
    print("")
' 2>/dev/null)"

# Pattern match against the command string
case "$cmd" in
  *"git push"*" main"*|*"git push"*" master"*|\
  *"git push origin main"*|*"git push origin master"*|\
  *"git push --force"*|*"git push -f "*|*"git push -f"|\
  *"git push"*" --force-with-lease"*" main"*)
    cat >&2 <<MSG
Blocked: direct push to main/master is disabled.

This project uses feature-branch flow with squash-merge via /ship.
To ship changes: run /ship (from the project) or:
  1. gh pr create --base main --head \$(git branch --show-current)
  2. Wait for CI green
  3. gh pr merge --squash --delete-branch

If you truly need to override (hotfix), use:
  /hotfix "<description>"
MSG
    exit 2
    ;;
esac

exit 0
