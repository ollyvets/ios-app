#!/usr/bin/env bash
# PostToolUse hook for Write|Edit.
# Formats the touched file with prettier if it's a JS/TS/JSON/MD file inside the project.
# Silent on success; reports failures to stderr but does not block.

set -u

# Claude passes the tool input as JSON on stdin.
payload="$(cat || true)"

# Extract file_path from either Write or Edit payload.
file_path="$(printf '%s' "$payload" | python3 -c 'import json,sys
try:
    d = json.load(sys.stdin)
    ti = d.get("tool_input", {}) or {}
    print(ti.get("file_path", ""))
except Exception:
    print("")
' 2>/dev/null)"

# Nothing to format
if [ -z "$file_path" ] || [ ! -f "$file_path" ]; then
  exit 0
fi

# Only format project files
case "$file_path" in
  "${CLAUDE_PROJECT_DIR:-}"/*) ;;
  *) exit 0 ;;
esac

# Only format supported extensions
case "$file_path" in
  *.ts|*.tsx|*.js|*.jsx|*.mjs|*.cjs|*.json|*.md|*.css|*.yml|*.yaml) ;;
  *) exit 0 ;;
esac

# Skip node_modules, build artifacts, and generated files
case "$file_path" in
  */node_modules/*|*/.next/*|*/out/*|*/dist/*|*/coverage/*|*/playwright-report/*|*/test-results/*) exit 0 ;;
esac

# Run prettier if available in the project; fall back silently if not installed yet
cd "${CLAUDE_PROJECT_DIR:-$(pwd)}" || exit 0
if [ -x "./node_modules/.bin/prettier" ]; then
  ./node_modules/.bin/prettier --write --log-level error "$file_path" >/dev/null 2>&1 || \
    echo "prettier-format: failed to format $file_path" >&2
fi

exit 0
