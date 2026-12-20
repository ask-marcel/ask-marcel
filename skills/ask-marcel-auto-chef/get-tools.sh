#!/usr/bin/env bash
# get-tools.sh: gets the program of ask-marcel-auto-chef on Linux and Mac, when the skill folder has no bin folder
# (an install with `npx skills`). On Windows, use get-tools.ps1.
#
# The version comes from `metadata.version` in SKILL.md, next to this script. The script reads
# ask-marcel-auto-chef-<version>-<platform>.zip and its .sha256 file from a local folder (--source), compares the
# SHA-256 of the zip with the .sha256 file, and checks the version in VERSION.json. Then it copies bin and
# VERSION.json to ~/.local/share/ask-marcel/auto-chef/<version>, outside the skill folder, so that an update of
# the skill does not delete the program. It marks bin/auto-chef as a program, and on a Mac it removes the
# quarantine mark of that folder.
#
# The Linux and Mac zips have no signature that this script can check. So it downloads nothing from a release:
# it reads a zip that the user has, from a local folder.
# The script asks nothing and starts no program of the zip. It prints each step.
#
# Usage:
#   bash get-tools.sh --source <folder> [--destination <folder>] [--platform linux-x64|macos-arm64] [--dry-run]
#
#   --source        the folder that holds the zip and the .sha256 file
#   --destination   the folder that gets bin and VERSION.json (default: ~/.local/share/ask-marcel/auto-chef/<version>)
#   --platform      the zip of this platform (default: this machine, Linux x64 or Mac Apple Silicon)
#   --dry-run       print what the script will do; read nothing, write nothing
set -euo pipefail

say() { printf 'get-tools: %s\n' "$1"; }
fail() {
  printf 'get-tools: %s\n' "$1" >&2
  exit 1
}

here="$(cd "$(dirname "$0")" && pwd)"
source=''
destination=''
platform=''
dry_run=0
while [ "$#" -gt 0 ]; do
  case "$1" in
    --source) source="${2:-}"; shift 2 ;;
    --destination) destination="${2:-}"; shift 2 ;;
    --platform) platform="${2:-}"; shift 2 ;;
    --dry-run) dry_run=1; shift ;;
    *) fail "unknown option $1" ;;
  esac
done

if [ "$platform" = '' ]; then
  machine="$(uname -s) $(uname -m)"
  case "$machine" in
    'Linux x86_64') platform='linux-x64' ;;
    'Darwin arm64') platform='macos-arm64' ;;
    *) fail "this machine is $machine: give --platform linux-x64 or --platform macos-arm64" ;;
  esac
fi
case "$platform" in
  linux-x64 | macos-arm64) ;;
  *) fail 'this script is for linux-x64 and macos-arm64. On Windows, use get-tools.ps1.' ;;
esac

version="$(tr -d '\r' < "$here/SKILL.md" | sed -n 's/^[[:space:]]\{1,\}version:[[:space:]]*"\{0,1\}\([0-9]\{1,\}\.[0-9]\{1,\}\.[0-9]\{1,\}\)"\{0,1\}[[:space:]]*$/\1/p' | head -n 1)"
[ "$version" != '' ] || fail 'SKILL.md has no metadata version.'
zip_name="ask-marcel-auto-chef-$version-$platform.zip"
[ "$source" != '' ] || source="https://github.com/ask-marcel/ask-marcel/releases/download/auto-chef-v$version"
[ "$destination" != '' ] || destination="$HOME/.local/share/ask-marcel/auto-chef/$version"

say "version $version"
say "source $source/$zip_name"
say "destination $destination"
case "$source" in
  http://* | https://*) fail 'these zips have no signature that this script can check, so it downloads nothing from a release. Get the zip from the release page, and give its folder with --source (INSTALL.md).' ;;
esac
if [ "$dry_run" = 1 ]; then
  say 'dry run, nothing is read and nothing is written.'
  exit 0
fi

work="$(mktemp -d "${TMPDIR:-/tmp}/auto-chef-tools-XXXXXX")"
trap 'rm -rf "$work"' EXIT
zip="$source/$zip_name"
[ -f "$zip" ] || fail "there is no $zip. Nothing is written."
[ -f "$zip.sha256" ] || fail "there is no $zip.sha256. Nothing is written."

# The zip comes on stdin: with a file name, sha256sum puts a `\` before the hash of a name with a backslash.
if command -v sha256sum > /dev/null 2>&1; then
  actual="$(sha256sum < "$zip" | cut -d ' ' -f 1)"
else
  actual="$(shasum -a 256 < "$zip" | cut -d ' ' -f 1)"
fi
expected="$(tr -d '\r' < "$zip.sha256" | cut -d ' ' -f 1 | tr '[:upper:]' '[:lower:]')"
[ "$expected" = "$actual" ] || fail "the SHA-256 of $zip_name is $actual, the .sha256 file says $expected. Nothing is written."
say "SHA-256 ok ($actual)"

unzipped="$work/unzipped"
if command -v unzip > /dev/null 2>&1; then
  unzip -q "$zip" -d "$unzipped"
elif command -v python3 > /dev/null 2>&1; then
  python3 -I -m zipfile -e "$zip" "$unzipped"
else
  fail "neither unzip nor python3 is here to open $zip_name. Install unzip. Nothing is written."
fi
package="$unzipped/ask-marcel-auto-chef"
held="$(tr -d '\r\n' < "$package/VERSION.json" | grep -o '"version"[[:space:]]*:[[:space:]]*"[^"]*"' | head -n 1 | sed 's/.*"\([^"]*\)"$/\1/')"
[ "$held" = "$version" ] || fail "the zip holds version $held, the skill is version $version. Nothing is written."
[ -f "$package/bin/auto-chef" ] || fail "the zip has no bin/auto-chef. Nothing is written."
say 'warning: these zips have no signature, so the program of this local source is not checked.'

mkdir -p "$destination"
cp -R "$package/bin" "$destination/"
cp "$package/VERSION.json" "$destination/"
chmod +x "$destination/bin/auto-chef"
# A zip that a browser downloads gives each file the quarantine mark, and Gatekeeper then blocks the program.
if [ "$platform" = 'macos-arm64' ] && command -v xattr > /dev/null 2>&1; then
  xattr -dr com.apple.quarantine "$destination" 2> /dev/null || true
fi
say "done. auto-chef is $destination/bin/auto-chef"
