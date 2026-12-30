#!/usr/bin/env bash
#
# Run Stryker mutation testing on the files that changed, plus any uncommitted
# edits and untracked files: an optional check while iterating. The CI gate
# (.github/workflows/ci.yml, every pull request and push) takes the changed lines
# from here and tests a fixed number of faults in them (scripts/mutate-lines.ts).
# The full sweep is .github/workflows/mutation.yml, started by hand.
#
# `--lines` prints the changed lines of each file, one file a line, and runs
# nothing (scripts/changed-lines.ts). A file that has none, as one that only moved,
# is left out. What it says for a person then goes to stderr.
#
# The base ref: BASE= wins; under GitHub Actions the range is the pull
# request's base branch or, on a push, github.event.before..HEAD (ci.yml
# exports it as GITHUB_EVENT_BEFORE; the zero SHA of a new branch and an
# unresolvable SHA fall back to HEAD~1), the same resolution as the commit
# gates. A repository's first push has neither a before nor a HEAD~1: every
# file in scope is new, so all of them are mutated, against the empty tree
# (2026-10-18; it exited 1 on "base ref 'HEAD~1' does not exist"). Without it a push to main has HEAD == origin/main and the run would
# test nothing.
#
# Locally the default is the branch's push ref (`@{push}`): the files changed since
# your last push. CI's run over the whole pull request is the gate, so the local
# run is a quick, optional check of the work CI has not seen yet (2026-10-23; it
# compared against origin/main and re-mutated every file the branch had touched,
# on every push). A branch never pushed falls back to origin/main. Skip the ref
# refresh with MUTATE_NO_FETCH=1 (offline, or when BASE is deliberately stale):
#
#   BASE=HEAD~3 bun run mutate:changed
#
# A repo with no `origin/main` yet (greenfield, before the first push) must set
# BASE to a local ref; an unknown base fails loudly rather than passing empty.
#
# See skills/atelier/references/workflow.md (Mutation testing).

set -euo pipefail

lines=""
if [ "${1:-}" = "--lines" ]; then
  lines=1
  exec 3>&1 1>&2
fi

zero_sha=0000000000000000000000000000000000000000
first_push=""
if [ -n "${BASE:-}" ]; then
  :
elif [ -n "${GITHUB_BASE_REF:-}" ]; then
  BASE="origin/${GITHUB_BASE_REF}"
elif [ "${GITHUB_EVENT_NAME:-}" = "push" ]; then
  before="${GITHUB_EVENT_BEFORE:-}"
  if [ -n "$before" ] && [ "$before" != "$zero_sha" ] && git rev-parse --quiet --verify "${before}^{commit}" >/dev/null 2>&1; then
    BASE="$before"
  elif git rev-parse --quiet --verify "HEAD~1^{commit}" >/dev/null 2>&1; then
    BASE=HEAD~1
  else
    BASE=$(git hash-object -t tree /dev/null)
    first_push=1
  fi
elif push_ref=$(git rev-parse --abbrev-ref --symbolic-full-name '@{push}' 2>/dev/null) \
     && git rev-parse --quiet --verify "${push_ref}^{commit}" >/dev/null 2>&1; then
  BASE="$push_ref"
else
  BASE=origin/main
fi

# `origin/*` is a LOCAL cache of the remote, moved only by a fetch. Against a
# stale ref, `$BASE...HEAD` still holds commits pushed long ago: the mutation
# set widens by files nobody touched, and the same list reads as "unpushed
# work". Refresh it, but never fail the run on a network error.
if [ -z "${MUTATE_NO_FETCH:-}" ] && [ "${BASE#origin/}" != "$BASE" ]; then
  git fetch --quiet origin "${BASE#origin/}" || true
fi

# An unknown BASE makes every diff below fail. This names the cause before git does.
if [ -n "$first_push" ]; then
  echo "mutate:changed: the repository's first push (no before, no HEAD~1): every file in scope is new"
elif ! git rev-parse --verify --quiet "$BASE^{commit}" >/dev/null; then
  echo "mutate:changed: base ref '$BASE' does not exist (fetch it, or set BASE=)" >&2
  exit 1
else
  echo "mutate:changed: base ${BASE} $(git rev-parse --short "$BASE")" \
       "($(git log -1 --format=%cr "$BASE")), HEAD +$(git rev-list --count "$BASE"..HEAD)"
fi

# Without a common ancestor the diff against BASE fails, and a run over nothing would pass.
if [ -z "$first_push" ] && ! git merge-base "$BASE" HEAD >/dev/null; then
  echo "mutate:changed: '$BASE' and HEAD have no common ancestor in this clone: cannot know which files changed" >&2
  exit 1
fi

# Files that differ from BASE, plus uncommitted and staged edits, plus
# untracked files, intersected with the mutation scope. Untracked matters: a
# brand-new source file appears in NO diff, so without it a new domain or
# use-case file is never mutated and the run still exits 0.
#
# git writes a name with a sign outside ASCII in quotes, which no pattern below would match.
names() { git -c core.quotePath=false "$@"; }
# bash turns `set -e` off inside `$( )`. Without it here, only the last question to git could fail the run.
changed=$( set -e; {
  if [ -n "$first_push" ]; then names diff --relative --name-only --diff-filter=ACMR "$BASE" HEAD
  else names diff --relative --name-only --diff-filter=ACMR "$BASE"...HEAD; fi
  names diff --relative --name-only --diff-filter=ACMR HEAD
  names diff --cached --relative --name-only --diff-filter=ACMR
  names ls-files --others --exclude-standard
} | sort -u)

# A name with a quote or a tab stays in quotes all the same, and would drop out of the list below without a word.
if quoted=$(grep -E '^"src/(domain|use-cases)/' <<<"$changed"); then
  echo "mutate:changed: git can only write this name in quotes, so the file cannot be tested: rename it: ${quoted}" >&2
  exit 1
fi

files=$(grep -E '^src/(domain|use-cases)/' <<<"$changed" \
  | grep -E '\.ts$' \
  | grep -vE '\.test\.ts$' \
  | grep -vE '/ports/' \
  || true)

if [ -z "$files" ]; then
  echo "mutate:changed: no files in mutation scope changed since ${BASE}"
  exit 0
fi

if [ -n "$lines" ]; then
  # From the commit where the branch began, so a line that only BASE changed since then is not one of ours.
  since=$BASE
  [ -n "$first_push" ] || since=$(git merge-base "$BASE" HEAD)
  bun run "$(dirname "$0")/changed-lines.ts" "$since" <<<"$files" >&3
  exit 0
fi

count=$(echo "$files" | wc -l | tr -d ' ')
echo "mutate:changed: testing ${count} file(s)"

# Stryker's --mutate takes ONE comma-separated value; repeated flags
# overwrite each other (the CLI keeps only the last one), so join the list.
mutate_arg=$(echo "$files" | paste -sd, -)

# --force rather than deleting the incremental file: the cache keys on source
# hashes, so a test-only change (a stronger assertion, same source) replays
# stale verdicts. --force ignores cached statuses and rebuilds the file, and
# unlike `rm -f reports/stryker-incremental.json` it does not hardcode a path
# that `stryker.conf.json` owns via `incrementalFile`.
bunx stryker run --force --mutate "$mutate_arg"

# Stryker's break judges the whole run's score, and under --mutate its report keeps earlier results
# for other files in that score: a file at 55.56 passed in a run that totalled 90.00 (2026-10-23).
# The per-file gate holds each file this run mutated to the same break.
set --
while IFS= read -r f; do set -- "$@" "$f"; done <<<"$files"
bun run scripts/check-mutation-score.ts "$@"
