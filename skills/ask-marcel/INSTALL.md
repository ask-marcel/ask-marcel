# Install the skill ask-marcel-auto-chef

For the agent that installs or updates this skill. Its program comes in one zip for each platform: `ask-marcel-auto-chef-<version>-<platform>.zip` (`win-x64`, `linux-x64` or `macos-arm64`), with a `.sha256` file. The program is `bin/auto-chef.exe` on Windows and `bin/auto-chef` on Linux and Mac.

- Case A: the user gave the zip, or its path. The skill has `bin/`.
- Case B: `npx skills add` or a marketplace copied the skill text, with no `bin/`.

## Case A: copy the zip

Do not start a program of the zip, download a file or change a setting.

1. Before any copy, ask the user one choice question: "Where do you want to install this skill?". Options, with full paths: "For all my projects (Recommended)" (the folder of your agent in the table), "Only for this project" (the same folder in the project), and a folder that the user names.

   | Agent | User skills folder |
   |:---|:---|
   | Claude Code | `~/.claude/skills/` |
   | Codex, OpenCode, Goose, Amp | `~/.agents/skills/` |
   | GitHub Copilot | `~/.copilot/skills/` or `~/.agents/skills/` |
   | Gemini CLI | `~/.gemini/skills/` or `~/.agents/skills/` |

2. In a git repository, propose to add `bin/` to `.gitignore`. Change it only after a yes.
3. A copy in another skills folder: tell the user, and delete it only after a yes.
4. Compare a SHA-256 that the user gives: `certutil -hashfile "<zip>" SHA256` (Windows), `sha256sum` (Linux), `shasum -a 256` (Mac). Stop if it differs.
5. If `<skills folder>/ask-marcel-auto-chef/` exists, tell the user both versions (`VERSION.json`). Remove it after a yes: it holds no user data.
6. Extract: `tar -xf "<zip>" -C "<skills folder>"` (Windows), `unzip "<zip>" -d "<skills folder>"` (Linux, Mac).
7. Check that `SKILL.md`, `VERSION.json`, the program and `bin/node_modules/` exist. If not, stop and tell the user.

## Case B: get the program

After the user's yes, run the script with the dry run, then without it:

- Windows: `powershell -NoProfile -ExecutionPolicy Bypass -File "<skill folder>\get-tools.ps1" -DryRun`.
- Linux, Mac: `bash "<skill folder>/get-tools.sh" --source <folder> --dry-run`. It downloads nothing: ask the user for the folder of the zip.

The program goes to `%LOCALAPPDATA%\ask-marcel\auto-chef\<version>\` (Windows) or `~/.local/share/ask-marcel/auto-chef/<version>/` (Linux, Mac). If the script stops, tell the user its last line. If company policy blocks scripts, obey it: use case A.

## Both cases

| Platform | Check |
|:---|:---|
| Windows | The exe is signed: `Get-AuthenticodeSignature "<exe>"` must give `Valid`. |
| Linux, Mac | If the program does not start: `chmod +x <bin>/auto-chef`. |
| Mac | Not tested on a real machine. Gatekeeper blocks a program from a downloaded zip: after a yes, run `xattr -dr com.apple.quarantine "<bin>"`, or the user allows it in System Settings, Privacy & Security. |
| Linux | The sign-in needs Edge, Chrome or Chromium, and a screen. With no screen: https://github.com/ask-marcel/ask-marcel-office-cli/blob/main/auth/USAGE.md#a-linux-server-with-no-screen (Playwright version: `bin/node_modules/playwright/package.json`), with `<bin>/auto-chef tool` before `ask-marcel-office-auth`. |

Then tell the user the version and the folder, and to say "first auto-chef run" in a new session, in the work folder.
