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

DEFAULT_DIRS=(.githooks packages/ask-marcel/.githooks)

# check REPO DIR...: exit 0 when every tracked file in the folders is 100755.
check() {
  local repo="$1" listed bad dir
  shift
  # Each folder by itself: an empty folder fails even when another folder holds hooks.
  for dir in "$@"; do
    # No hook listed is a failure to check, never a pass: zero files checked is zero files executable.
    if [ -z "$(git -C "$repo" ls-files -- "$dir")" ]; then
      echo "check-hooks-executable: no tracked file in $dir; nothing was checked" >&2
      return 1
    fi
  done
  listed=$(git -C "$repo" ls-files -s -- "$@")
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
  local tmp var
  # Clear what a hook or an alias hands to git (GIT_DIR, GIT_INDEX_FILE, ...): the self-test's git calls must
  # reach only its own temporary repository, never the repository around it.
  while read -r var; do unset "$var"; done < <(git rev-parse --local-env-vars)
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
  git -C "$tmp" rm -q --cached hooks/commit-msg
  if check "$tmp" hooks empty >/dev/null 2>&1; then
    echo "selftest FAIL: a folder with no tracked hook was accepted next to a folder with an executable hook" >&2; return 1
  fi
  # A hook or a git alias hands GIT_DIR to its command. The self-test reruns itself under the GIT_DIR of a
  # throwaway repository with a separate git dir (the shape of a linked worktree's clone): it must pass and leave
  # that repository as it was. HOOKS_SELFTEST_CHILD stops the child from starting a child of its own.
  if [ -z "${HOOKS_SELFTEST_CHILD:-}" ]; then
    local before after
    git init -q --separate-git-dir "$tmp/victim.git" "$tmp/victim"
    before=$(repo_state "$tmp/victim.git")
    if ! HOOKS_SELFTEST_CHILD=1 GIT_DIR="$tmp/victim.git" bash "${BASH_SOURCE[0]}" --selftest >/dev/null 2>&1; then
      echo "selftest FAIL: the self-test failed under the GIT_DIR of another repository" >&2; return 1
    fi
    after=$(repo_state "$tmp/victim.git")
    if [ "$before" != "$after" ]; then
      echo "selftest FAIL: the self-test changed the config, HEAD or refs of the repository named by GIT_DIR" >&2; return 1
    fi
  fi
  echo "selftest OK: rejects a hook stored as 100644, a folder with no hook, and a folder with no hook next to one with an executable hook; accepts an executable hook; leaves the repository named by GIT_DIR unchanged"
}

# repo_state GITDIR: the config, HEAD and refs of a git dir, read as files (no git call, so no GIT_* variable counts).
repo_state() {
  cat "$1/config" "$1/HEAD"
  find "$1/refs" -type f -print -exec cat {} \; | sort
  if [ -f "$1/packed-refs" ]; then cat "$1/packed-refs"; fi
}

if [ "${1:-}" = "--selftest" ]; then
  selftest
  exit 0
fi

if [ "$#" -eq 0 ]; then
  set -- "${DEFAULT_DIRS[@]}"
fi
check "$(git rev-parse --show-toplevel)" "$@"
