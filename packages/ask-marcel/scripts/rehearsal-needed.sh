#!/usr/bin/env bash
#
# Says if a pull request needs the rehearsal of the signing login: "rehearse=true" or "rehearse=false" on stdout, for
# $GITHUB_OUTPUT. release-pins.json also holds the pins of other programs, and a change of those needs no rehearsal.
# True when a file of the signing scripts or the workflow changed, or the simplySign part of the pins.
#
# Usage: bash scripts/rehearsal-needed.sh <base commit>   # with no base (a start by hand): always true
set -euo pipefail

base="${1:-}"
pins=packages/ask-marcel/release-pins.json
cd "$(git rev-parse --show-toplevel)"
if [ -z "$base" ]; then echo 'rehearse=true'; exit 0; fi

# The base has no pins at this path (the package moved): nothing to compare, so the rehearsal runs.
git rev-parse --verify --quiet "$base^{commit}" >/dev/null
if [ -z "$(git ls-tree "$base" -- "$pins")" ]; then echo 'rehearse=true'; exit 0; fi

changed=$(git diff --name-only "$base" HEAD -- .github/workflows/signing-rehearsal.yml packages/ask-marcel/scripts/simplysign)
before=$(git show "$base:$pins" | jq -S .simplySign)
after=$(jq -S .simplySign "$pins")
if [ -n "$changed" ] || [ "$before" != "$after" ]; then echo 'rehearse=true'; else echo 'rehearse=false'; fi
