# The zip for Bun

Read this file when `platform` in `VERSION.json` is `bun`, or when `bin/` has `ask-marcel.js` and no `ask-marcel.exe` on Windows.

This zip holds no compiled program. Bun (https://bun.sh), a program that the owner has already, runs files that a person can read. All commands, tools and answers are the same as in the other zips.

## 1. The command

| System | `<ask-marcel>` |
|:---|:---|
| Linux, Mac | `<package>/bin/ask-marcel`, as in the other zips. It finds Bun by itself. |
| Windows | Four words: `"<bun>" "--config=<package>\bin\bunfig.toml" "--tsconfig-override=<package>\bin\tsconfig.json" "<package>\bin\ask-marcel.js"` |

- `<bun>` is the full path of `bun.exe`: from the PATH, else `%USERPROFILE%\.bun\bin\bun.exe`. In PowerShell, put `&` before the line.
- **Always use the whole command, also in a brief for a helper agent, in a scheduled run and in a line for the owner.** Without the two options, Bun can run code from the folder where you start it, before Ask Marcel can stop it. Never write `bun <file>`, `bunx` or `bun run`.
- For the tools, use the `command` arrays of `paths`, complete, as always.
- `BUN_OPTIONS` and `BUN_INSPECT_PRELOAD` in the environment of the owner can make Bun run other code first. `bin/ask-marcel` removes them. A command that starts Bun directly, so each one on Windows, does not. Never set them yourself.
- On Windows, write no `.cmd` or `.bat` file for it: `cmd` can read a part of an address as a second command.

## 2. The install

`INSTALL.md` counts, with these differences:

- The program of step 5 is `bin/ask-marcel` (Linux, Mac) or `bin/ask-marcel.js` (Windows).
- Before step 6, run `bun --version`. It must be the `needsBun` of `VERSION.json` or newer. With no Bun or an older one, stop: the old version stays. Tell the owner to install or update Bun from https://bun.sh, or to take the normal zip, which needs no Bun. Never install or update Bun yourself.
- The Windows check of the signature does not count: there is no program of ours. `signer` is `null`. Say: "This zip has no signature. Its code can be read, but only the comparison of its fingerprint shows that it is the zip of the release page." Go on only after a yes.
- Linux, Mac: `chmod +x <bin>/ask-marcel` is always necessary when an unzip lost the mark of a program ("permission denied").

An install can change from one form to the other: section 5 of `update.md` is the same. For its commands with the old program, look which form the old folder has.

## 3. When it does not start

| Message | Do |
|:---|:---|
| "there is no Bun on this computer", or Windows finds no `bun` | Bun was removed or moved. The owner installs it again, or takes the normal zip. |
| "it needs Bun ... or newer" | The owner updates Bun. |
| "Bun cannot run a file in a folder with ? or \ in its name" | Linux, Mac: the skill must go to another folder. Ask the owner which one. |
| "Bun must get the two settings files" | The command was not complete. Use the line of the message. |

The background update needs Bun too. When Bun moved, the next `paths` corrects the job. When Bun is gone, the job starts nothing and says nothing: the owner sees it at the next run or question, because then nothing of Ask Marcel starts.
