#!/usr/bin/env bash
# The first gate of the release workflow: a release comes only from a tag that names the version of package.json
# ("v" + version), on a commit that is on main, and the checkout is that commit. CHANGELOG.md must have a section for
# the version: the release notes come from it, and without it the run would stop only after the signature.
#
# Usage (from packages/ask-marcel, with the full history): bash scripts/check-release-tag.sh <tag> | --rehearsal
# --rehearsal is for a run by hand: there is no tag, so it checks only the version and CHANGELOG.md.
# It prints `version=<version>` on its last line, for $GITHUB_OUTPUT.
set -euo pipefail

fail() {
  printf 'check-release-tag: %s\n' "$1" >&2
  exit 1
}

tag="${1:-}"
[ "$tag" != '' ] || fail 'give the tag.'
version="$(tr -d '\r' < package.json | sed -n 's/^  "version": "\([^"]*\)",\{0,1\}$/\1/p' | head -n 1)"
printf '%s\n' "$version" | grep -qE '^[0-9]+\.[0-9]+\.[0-9]+$' || fail "package.json has no version of three numbers: \"$version\"."
if [ "$tag" != --rehearsal ] && [ "$tag" != "v$version" ]; then
  fail "the tag is $tag, but package.json is version $version: the tag must be v$version."
fi
# `release` is the public name in the program, which it compares with latest.json. A test build has a name such as test-2.
release="$(tr -d '\r' < package.json | sed -n 's/^  "release": "\([^"]*\)",\{0,1\}$/\1/p' | head -n 1)"
if [ "$tag" != --rehearsal ] && [ "$release" != '' ] && [ "$release" != "$version" ]; then
  fail "package.json names the release \"$release\", but the tag is $tag: the release must be \"$version\"."
fi
tr -d '\r' < CHANGELOG.md | awk -v version="$version" '$1 == "##" && $2 == version { found = 1 } END { exit !found }' \
  || fail "CHANGELOG.md has no section \"## $version\"."
if [ "$tag" = --rehearsal ]; then
  printf 'check-release-tag: a rehearsal of version %s, with no tag\n' "$version" >&2
  printf 'version=%s\n' "$version"
  exit 0
fi
commit="$(git rev-parse --quiet --verify "refs/tags/$tag^{commit}")" || fail "there is no tag $tag here."
[ "$commit" = "$(git rev-parse HEAD)" ] || fail "the checkout is not the commit of $tag."
git merge-base --is-ancestor "$commit" origin/main || fail "the commit of $tag is not on main."
printf 'check-release-tag: %s is version %s, on main\n' "$tag" "$version" >&2
printf 'version=%s\n' "$version"
