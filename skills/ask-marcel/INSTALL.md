# Install the skill ask-marcel

The zip is `ask-marcel-<platform>.zip` (`win-x64`, `linux-x64`, `macos-arm64`, or `bun`: read `references/bun.md` too). Its program is `bin/ask-marcel.exe` (Windows) or `bin/ask-marcel`.

- Case A: the user gave the zip.
- Case B: `npx skills add` or a marketplace copied the skill text, with no `bin/`.

`ask-marcel-auto-chef/` is the old name of this skill: `references/update.md`, section 5.

## Case A: copy the zip

Do not start a program of the zip, download a file or change a setting. After a stop, say where `<new>` (step 4) is, and offer to delete it.

1. Ask: "Where do you want this skill?". Options, with full paths: "For all my projects (Recommended)" (below), "Only for this project", another folder.

   - Claude Code: `~/.claude/skills/`
   - Codex, OpenCode, Goose, Amp, GitHub Copilot, Gemini CLI, Kimi Code: `~/.agents/skills/`
   - Hermes: `~/.hermes/skills/` (Windows: `%LOCALAPPDATA%\hermes\skills\`)
   - Another agent: see its documentation.

2. In a git repository, add `bin/` to `.gitignore` after a yes.
3. Compare the SHA-256 of the zip with the one on https://github.com/ask-marcel/ask-marcel/releases: `certutil -hashfile "<zip>" SHA256` (Windows), `sha256sum` (Linux), `shasum -a 256` (Mac). If you cannot read it, the user compares, or gives the `.sha256` file. No comparison, or it differs: stop, also when the user says go on.
4. Extract into `<new>`, a new empty folder beside `<skills folder>`, never in a skills folder: `tar -xf "<zip>" -C "<new>"` (Windows), `unzip "<zip>" -d "<new>"` (Linux, Mac).
5. In `<new>/ask-marcel/`, stop if `SKILL.md`, `VERSION.json`, the program or `bin/node_modules/` is missing. Do the checks of "Both cases".
6. For an old `ask-marcel/` in `<skills folder>` and each other skills folder, also `~/.copilot/skills/`, `~/.gemini/skills/` and `~/.kimi-code/skills/`: look for `INSTRUCTIONS.md` in it. With it: name both versions (`release`, else `version`, of `VERSION.json`). Without it, it is another skill. Ask to replace it. On a no in `<skills folder>`, stop.
7. Do section 5 of `<new>/ask-marcel/references/update.md`. Never delete the old folder before.

## Case B: get the program

After the yes of "Both cases", first as a dry run:

- Windows: `powershell -NoProfile -ExecutionPolicy Bypass -File "<skill folder>\get-tools.ps1" -DryRun`.
- Linux, Mac: `bash "<skill folder>/get-tools.sh" --source "<zip folder>" --dry-run`.

It goes to `%LOCALAPPDATA%\ask-marcel\<version>\` (Windows) or `~/.local/share/ask-marcel/<version>/` (Linux, Mac). If it fails: show its last line, then case A.

## Both cases

Nothing starts the program before the yes.

| Platform | Check |
|:---|:---|
| All | `signer` in `VERSION.json` is `null`: say that the program has no signature, and go on only after a yes. |
| Windows | `Get-AuthenticodeSignature "<exe>"` must give `Valid`, with the `thumbprint` of `signer`. With `signer` `null`: `NotSigned`. Else stop. |
| Linux, Mac | `chmod +x <bin>/ask-marcel`. |
| Mac | Not tested. macOS can block it: after a yes, run `xattr -dr com.apple.quarantine "<bin>"`. |
| Linux | The sign-in needs a screen (same page). No Edge and no Chrome: `references/browser.md`. |

Say the version, the folder, and what to write in a new session of the work folder: "first Ask Marcel run" (after an update: "run Ask Marcel").
