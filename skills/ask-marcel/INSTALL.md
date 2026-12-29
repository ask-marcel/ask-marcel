# Install the skill ask-marcel

The zip is `ask-marcel-<platform>.zip` (`win-x64`, `linux-x64` or `macos-arm64`). Its program is `bin/ask-marcel.exe` (Windows) or `bin/ask-marcel`.

- Case A: the user gave the zip.
- Case B: `npx skills add` or a marketplace copied the skill text, with no `bin/`.

Always, in each skills folder: `ask-marcel-auto-chef/` is the old name of this skill: the user pauses its tasks, and you remove it after a yes. Each task must say "run Ask Marcel phase 1".

## Case A: copy the zip

Do not start a program of the zip, download a file or change a setting.

1. Ask: "Where do you want to install this skill?". Options, with full paths: "For all my projects (Recommended)" (the table), "Only for this project", another folder.

   | Agent | User skills folder |
   |:---|:---|
   | Claude Code | `~/.claude/skills/` |
   | Codex, OpenCode, Goose, Amp, GitHub Copilot, Gemini CLI | `~/.agents/skills/` |

2. In a git repository, add `bin/` to `.gitignore` after a yes.
3. Do step 5 in each other skills folder too, also `~/.copilot/skills/` and `~/.gemini/skills/`.
4. Compare the SHA-256 of the zip with the one on https://github.com/ask-marcel/ask-marcel/releases: `certutil -hashfile "<zip>" SHA256` (Windows), `sha256sum` (Linux), `shasum -a 256` (Mac). If you cannot read it, ask the user to compare. Stop if it differs. If `signer` in the zip's `VERSION.json` is `null`, tell the user that the program has no signature, and go on only after a yes.
5. If `<skills folder>/ask-marcel/` exists, look for `INSTRUCTIONS.md` in it. With it: tell the user both versions (`release`, else `version`, of `VERSION.json`). Without it, it is another skill. After a yes, do section 5 of its `references/update.md` (if there) and remove it: no user data. On a no in `<skills folder>`, stop.
6. Extract: `tar -xf "<zip>" -C "<skills folder>"` (Windows), `unzip "<zip>" -d "<skills folder>"` (Linux, Mac).
7. Stop if `SKILL.md`, `VERSION.json`, the program or `bin/node_modules/` is missing.

## Case B: get the program

After a yes, run the script with the dry run, then without it:

- Windows: `powershell -NoProfile -ExecutionPolicy Bypass -File "<skill folder>\get-tools.ps1" -DryRun`.
- Linux, Mac: `bash "<skill folder>/get-tools.sh" --source <folder> --dry-run`. Ask the user for the folder of the zip.

The program goes to `%LOCALAPPDATA%\ask-marcel\<version>\` (Windows) or `~/.local/share/ask-marcel/<version>/` (Linux, Mac). If it stops or policy blocks it: show its last line, then case A.

## Both cases

| Platform | Check |
|:---|:---|
| Windows | `Get-AuthenticodeSignature "<exe>"` must give `Valid`, with the `thumbprint` of `signer`. With `signer` `null`, it must give `NotSigned`. Else stop. |
| Linux, Mac | If it does not start: `chmod +x <bin>/ask-marcel`. |
| Mac | Not tested. If Gatekeeper blocks it: after a yes, `xattr -dr com.apple.quarantine "<bin>"`. |
| Linux | The sign-in needs a screen. Else: https://github.com/ask-marcel/ask-marcel-office-cli/blob/main/auth/USAGE.md#a-linux-server-with-no-screen, with `<bin>/ask-marcel tool` before `ask-marcel-office-auth`. No Edge and no Chrome: `references/browser.md`. |

Say the version, the folder, and what to write in a new session of the work folder: "first Ask Marcel run" (after an update: "run Ask Marcel").
