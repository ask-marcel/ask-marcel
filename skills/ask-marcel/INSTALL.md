# Install the skill ask-marcel

The zip is `ask-marcel-<platform>.zip` (`win-x64`, `linux-x64`, `macos-arm64`, or `bun`: read `references/bun.md` too). Its program: `bin/ask-marcel`, Windows: `bin/ask-marcel.exe`.

- Case A: a zip.
- Case B: `npx skills add` or a marketplace copied the skill text, with no `bin/`.

`ask-marcel-auto-chef/` is the old name of this skill.

## Case A

Start no program of the zip, download nothing, change no setting. After a stop, say where `<new>` (step 4) is, and offer to delete it.

1. Your user skills folder is the one that your own documentation or settings name. Examples:

   - Claude Code: `~/.claude/skills/`
   - Codex, Gemini CLI, Kimi Code: `~/.agents/skills/` (others: only if they read it)
   - Hermes: `~/.hermes/skills/` (Windows: `%LOCALAPPDATA%\hermes\skills\`)

   Without programs, files and internet on this computer, stop: `references/harnesses.md`, section 5.

2. Ask: "Where do you want this skill?". With full paths: "For all my projects (Recommended)", "Only for this project" (git: after a yes, `bin/` into `.gitignore`), another folder.
3. Compare the SHA-256 of the zip with the one on https://github.com/ask-marcel/ask-marcel/releases: `certutil -hashfile "<zip>" SHA256`, `sha256sum` or `shasum -a 256`. Not readable: the user compares, or gives the `.sha256` file. No comparison, or it differs: stop, also when the user says go on.
4. Extract into `<new>`, a new empty folder beside `<skills folder>`, never in a skills folder: `Expand-Archive -LiteralPath '<zip>' '<new>'` (PowerShell), `unzip "<zip>" -d "<new>"`.
5. **Bun zip: first run `bun --version` (`references/bun.md`).** In `<new>/ask-marcel/`, stop if `SKILL.md`, `VERSION.json`, the program or `bin/node_modules/` is missing. Do the checks of "Both cases".
6. For an old `ask-marcel/` in `<skills folder>` and each other skills folder, also `~/.copilot/skills/`, `~/.gemini/skills/` and `~/.kimi-code/skills/`: look for `INSTRUCTIONS.md` in it. With it: name both versions (`VERSION.json`). Without it, it is another skill. Ask to replace it. On a no in `<skills folder>`, stop.
7. Do section 5 of `<new>/ask-marcel/references/update.md`. Never delete the old folder before.

## Case B: get the program

After the yes of "Both cases", first as a dry run:

- `powershell -NoProfile -ExecutionPolicy Bypass -File "<skill folder>\get-tools.ps1" -DryRun`.
- `bash "<skill folder>/get-tools.sh" --source "<zip folder>" --dry-run`.

Target: `%LOCALAPPDATA%\ask-marcel\<version>\` or `~/.local/share/ask-marcel/<version>/`. If it fails: show its last line, then case A.

## Both cases

Nothing starts the program before the yes.

|Platform|Check|
|:---|:---|
| All | `signer` in `VERSION.json` is `null`: say that the program has no signature, and go on only after a yes. |
| Windows | `Get-AuthenticodeSignature "<exe>"` must give `Valid`, with the `thumbprint` of `signer`. With `signer` `null`: `NotSigned`. Else stop. |
| Linux, Mac | `chmod +x <bin>/ask-marcel`. |
| Mac | Not tested. macOS can block it: after a yes, `xattr -dr com.apple.quarantine "<bin>"`. |
| Linux | The sign-in needs a screen. No Edge and no Chrome: `references/browser.md`. No screen: section "Linux: no screen". |

Say version, folder.

- **You replaced or removed an old version:** say "run Ask Marcel" in a new session. Check there that you find the skill. Never open `first-steps.md`.
- **Only after a new install:** `references/first-steps.md` ("first Ask Marcel run").
