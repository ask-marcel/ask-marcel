#!/usr/bin/env bash
#
# Gate: every git hook of the repository is executable in the git index.
#
# Git runs a hook only when its file is executable. A hook stored as 100644 is
# skipped with a hint, and the commit goes on: no size, lint, typecheck,
# identity or message check runs, and nothing says so loudly. Until 2026-12-20
# the four hooks of this repository were stored as 100644, so no clone ran them.
# The mode lives in the index, not in the working tree, so the gate reads the
# index: a local `chmod +x` that never reached a commit does not count.
#
# Usage:
#   bash scripts/check-hooks-executable.sh [dir ...]   # default: the two hook folders below
#   bash scripts/check-hooks-executable.sh --selftest  # prove it rejects a 100644 hook and an empty folder
#
# The folders are relative to the top of the repository, from wherever it runs.
set -euo pipefail

DEFAULT_DIRS=(.githooks packages/auto-chef/.githooks)

# check REPO DIR...: exit 0 when every tracked file in the folders is 100755.
check() {
  local repo="$1" listed bad
  shift
  listed=$(git -C "$repo" ls-files -s -- "$@")
  # No hook listed is a failure to check, never a pass: zero files checked is zero files executable.
  if [ -z "$listed" ]; then
    echo "check-hooks-executable: no tracked file in $*; nothing was checked" >&2
    return 1
  fi
  bad=$(printf '%s\n' "$listed" | awk '$1 != "100755" {print "      " $1 "  " $4}')
  if [ -n "$bad" ]; then
    {
      echo "  ╳ a git hook is not executable in the index, so git skips it:"
      echo "$bad"
      echo "  fix: git update-index --chmod=+x <file>, and chmod +x <file> in the working tree"
    } >&2
    return 1
  fi
  echo "check-hooks-executable: $(printf '%s\n' "$listed" | wc -l | tr -d ' ') hook file(s) executable in $*"
}

selftest() {
  local tmp
  tmp=$(mktemp -d)
  trap "rm -rf '$tmp'" RETURN
  git -C "$tmp" init -q .
  mkdir -p "$tmp/hooks" "$tmp/empty"
  printf '#!/usr/bin/env bash\n' > "$tmp/hooks/pre-commit"
  git -C "$tmp" add hooks/pre-commit
  git -C "$tmp" update-index --chmod=+x hooks/pre-commit
  if ! check "$tmp" hooks >/dev/null; then
    echo "selftest FAIL: an executable hook was rejected" >&2; return 1
  fi
  printf '#!/usr/bin/env bash\n' > "$tmp/hooks/commit-msg"
  git -C "$tmp" add hooks/commit-msg
  git -C "$tmp" update-index --chmod=-x hooks/commit-msg
  if check "$tmp" hooks >/dev/null 2>&1; then
    echo "selftest FAIL: a hook stored as 100644 was accepted" >&2; return 1
  fi
  if check "$tmp" empty >/dev/null 2>&1; then
    echo "selftest FAIL: a folder with no tracked hook was accepted" >&2; return 1
  fi
  echo "selftest OK: rejects a hook stored as 100644 and a folder with no hook, accepts an executable hook"
}

if [ "${1:-}" = "--selftest" ]; then
  selftest
  exit 0
fi

if [ "$#" -eq 0 ]; then
  set -- "${DEFAULT_DIRS[@]}"
fi
check "$(git rev-parse --show-toplevel)" "$@"
