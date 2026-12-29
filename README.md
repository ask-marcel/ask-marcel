# ask-marcel skills

Skills for coding agents that work with Microsoft 365. Each skill has its text in `skills/<name>/` and its code in `packages/`.

## Skills

| Skill | Text | Code | What it does |
|:---|:---|:---|:---|
| ask-marcel | [`skills/ask-marcel/`](skills/ask-marcel/) | [`packages/ask-marcel/`](packages/ask-marcel/) | Answers a question about your Microsoft 365 with its sources, and makes a daily action plan and unsent reply drafts, with a local markdown store |

## Install

There are two ways. Both put the folder `ask-marcel` into the user skills folder of your agent. Your data stays in the workspace folder `.marcel/`, outside the skill folder.

| Way | What you do |
|:---|:---|
| The zip | Download `ask-marcel-win-x64.zip` from the release, drop it into your agent, and ask it to install this skill locally. The agent follows `INSTALL.md` of the zip: it copies the folder, and starts no program. The zip has one exe, `bin/ask-marcel.exe`, which also holds ask-marcel-office-sync and the three office tools, so the machine needs nothing else: no Bun, no Node, no npm. |
| `npx skills` | `npx skills add ask-marcel/ask-marcel` copies the text of the skill, with no exes. At the first run, the agent asks you, then runs `get-tools.ps1` of the skill: it gets the zip of the same version from the release, checks its SHA-256 and the signature, and puts the exe in `%LOCALAPPDATA%\ask-marcel\<version>`. **This does not work yet:** the programs have no signature, so the script downloads nothing. Use the zip. |

**The programs are not signed yet.** Windows can show a warning. Your agent compares the SHA-256 of the zip with the one on the release page, tells you that there is no signature, and goes on only after your yes.

If you have the version with the old name, auto-chef:

1. Pause each scheduled task of the old version, and wait for the end of a run in progress.
2. Install this version. Your agent removes the old skill folder `ask-marcel-auto-chef` after your yes.
3. Change the sentence of each task to "run Ask Marcel phase 1". The old sentence, "run auto-chef phase 1", starts nothing any more.
4. Say "run Ask Marcel" one time, and answer its questions. Then start the tasks again.

A third way is in test: `.claude-plugin/marketplace.json` offers the skill as a plugin, so an app that reads marketplaces installs and updates it. The app copies this whole repository into its cache, and loads only the one skill of it. The program comes as with `npx skills`. If your app has the plugin `ask-marcel-auto-chef` from it, that is the old name of this skill: remove it, so that not both are there. Do not use it before the first signed release: `get-tools.ps1` downloads nothing before then.

To update, replace the folder `ask-marcel` with the one of the new version. Ask Marcel tells you when there is one, from `test-2` on: see the next section.

## The check for a new version

When you use Ask Marcel, at most once a day, it asks GitHub if there is a newer version. It reads one small public file, [`latest.json`](latest.json). The request says nothing about you, your company or your version. GitHub sees the internet address of your computer, as at a download, and we receive nothing.

It only tells you. It downloads and installs nothing: you get the address of the release page and the name of the zip for your computer. Say "stop checking for updates" to switch it off, and "check for updates again" to switch it on. For a computer where nothing may ask, set `ASKMARCEL_UPDATE_CHECK=off`.

## What stays on your computer

The program keeps your data on your computer. Treat that computer and its backups as you treat your mailbox.

| Where | What it holds |
|:---|:---|
| `~/.ask-marcel/token-cache.json` | The keys of your Microsoft 365 sign-in. A person or a program that copies this file can use them until they end, with no password. |
| `~/.ask-marcel/browser-profile/` | The browser session of the sign-in. It can stay signed in for about 90 days. |
| `~/.ask-marcel/runs/` | What each write changed, so that you can undo it: ids, subjects, the text that a draft had before, and files that were removed. A run stays for 30 days, and the next write after that deletes it. |
| `<work folder>/.marcel/store/` | A copy of your mail, calendar, tasks and chats as text files, with no encryption of its own. If you choose them: files, Teams channels, group inboxes, notes and plans too. A copy from an older version can also hold pages of people. |
| `<work folder>/.marcel/` | The memory, your open items, the research, the drafts of the last runs and the log of the writes. |
| `%LOCALAPPDATA%\ask-marcel\update.json` (Windows), `~/.local/share/ask-marcel/update.json` (Linux, Mac) | The newest version that Ask Marcel knows, the day of the last check, and your answers about it. |
| `background-job.json` in the same folder as `update.json` | Only with the background update: the paths of the work folders, and the program that the job starts. |
| `<work folder>/` | The plan of each week (`ask-marcel-plan-<day>.md`), and the files with the clean-up, the alerts and the texts for Teams. |

**One sign-in reads and writes.** You sign in through two web pages of Microsoft: the Teams web client, then the Microsoft 365 web page. Each page gives its own keys, with the rights that Microsoft gave to that page, and the program cannot ask for fewer. These rights include changes to your mail, and they can include more than the program uses.

**What the program does not do.** It has no command that sends a mail, posts in Teams or invites a person, and each write command is off until you turn it on. These are limits of the program, not of the keys: another program with a copy of the keys does not have them.

To see the rights, run `ask-marcel.exe tool ask-marcel-office-auth status`: it prints the names of the rights (`scopes`) of each key, and never a key. Do not open the token file, and do not give it to an agent.

To end the sign-in on this computer, run `ask-marcel.exe tool ask-marcel-office-auth logout`: it deletes the token file and the browser profile. It does not delete `~/.ask-marcel/runs/` or the work folder: delete them yourself when you do not need them. With no `runs` folder, no earlier write can be undone. If you think that a person copied the keys, also sign out of all sessions in your Microsoft account, or ask your IT team to do it.

## The background update

Ask Marcel can keep the copy up to date while you work. It asks you first, and without your yes nothing runs. After a yes, a job in the scheduler of your computer starts it every 30 minutes, in the hours that you chose, also when your AI app is closed. It works while the computer is on and you are signed in to it. It uses no AI, and it changes no mail, no event and no task. For slides or an `.rtf` file in a new mail or group post, it puts a copy in the folder `.ask-marcel-temp` of your OneDrive to make a PDF, then deletes it. When that delete fails, the copy can stay there.

About once a day, a browser window for the Microsoft sign-in can open by itself, and it should close again by itself. When it does not work, it comes again at most two times a day, or three on the first day or with very long hours. Each work folder counts for itself. Do not type in it, and do not approve a sign-in request on your phone that you did not expect. When Ask Marcel says that you must sign in, say "Ask Marcel, sign in".

**This part is new.** On one Windows computer, the set-up and a first update worked. Nobody has tried it on a normal computer over a whole day yet, nobody has watched the window that opens by itself, and Linux and Mac were not tried.

To stop it, say "Ask Marcel, switch off the background update". For some days only: "Ask Marcel, pause the background update".

## Remove Ask Marcel

Say "Remove Ask Marcel", before you delete a folder. It switches off the background update and ends the sign-in, then removes the skill and the program. Your work folder stays: it has your plans and the copy of your mail in `.marcel/`, so delete it yourself when you do not need it.

**Did you delete the skill folder already?** The program can be in another folder (after `npx skills` or a marketplace), and then the background update goes on. Delete its job by hand:

| System | The job | How to delete it |
|:---|:---|:---|
| Windows | The task "Ask Marcel background update ..." | Open "Task Scheduler" from the Start menu, find it in "Task Scheduler Library", right-click, "Delete" |
| Linux | `ask-marcel-background.timer` | `systemctl --user disable --now ask-marcel-background.timer`, then delete this file and `ask-marcel-background.service` in `~/.config/systemd/user/` |
| Mac | `com.ask-marcel.background` | `launchctl bootout gui/$(id -u)/com.ask-marcel.background`, then delete `~/Library/LaunchAgents/com.ask-marcel.background.plist` |

Then delete the folder with the program: `%LOCALAPPDATA%\ask-marcel` on Windows, `~/.local/share/ask-marcel` on Linux and Mac. To end the sign-in with no program, delete `~/.ask-marcel/token-cache.json` and `~/.ask-marcel/browser-profile/`.

## Plugins

A plugin is one markdown file that adds a source, a research tool or a rule to the daily run, with no change to the skill. A full run works with no plugin. A source plugin has three parts:

| Part | What it does | Who uses it | Where it is in the file |
|:---|:---|:---|:---|
| Collect | Gets the new data of the source | `collect` (kind `script`), or the main run (kind `agent`) | `run` and `output`, or `## Collect` |
| Read | Tells the triage how to read that data | The triage | `## Read` and `## Rules` |
| Research | Gives the researcher read-only commands | The researcher | `## Research` |

A rule plugin (`kind: rule`, planned) gives rules and a map to the helper agents. The complete guide, with the front matter, the problems and their causes, and one sample of each kind: [`skills/ask-marcel/references/plugins.md`](skills/ask-marcel/references/plugins.md). A test of the package runs each sample of the guide through the real parser.

## Releases

Each release has the tag `v<version>`, for example `v1.0.0`, and holds six files: three zips, each with its checksum.

| File | Content |
|:---|:---|
| `ask-marcel-win-x64.zip` | The skill for Windows x64: the text, `VERSION.json`, the license files and `bin/ask-marcel.exe` |
| `ask-marcel-linux-x64.zip` | The same for Linux x64, with the program `bin/ask-marcel` |
| `ask-marcel-macos-arm64.zip` | The same for a Mac with Apple silicon, with the program `bin/ask-marcel` |
| `<zip>.sha256` | The SHA-256 checksum of each zip |

The license files are `LICENSE`, for Ask Marcel, and `THIRD-PARTY-NOTICES.txt`, for the libraries and Bun in the program.

```bash
gh release download v1.0.0 --repo ask-marcel/ask-marcel
```

## Verify a release zip

1. Compare the checksum of the zip with the `.sha256` file:

   ```powershell
   Get-FileHash .\ask-marcel-win-x64.zip -Algorithm SHA256
   ```

2. Read `ask-marcel/VERSION.json`: it names the version of the skill, the signer of the exe, and the version and the commit of each tool inside it.
3. Check the signature of the exe, then run it. `signer` is `null` in `VERSION.json`: the program is not signed, and `NotSigned` is the right answer. Any other status than `Valid` or this one is wrong:

   ```powershell
   Get-AuthenticodeSignature .\ask-marcel\bin\ask-marcel.exe
   .\ask-marcel\bin\ask-marcel.exe --version
   .\ask-marcel\bin\ask-marcel.exe paths
   ```

   `paths` must name each tool with `"place": "package"` and the command `["<path of ask-marcel.exe>", "tool", "<tool>"]`.

## Build from the source

The code, the tests, the gates and the build of each skill are in its package. For ask-marcel: [`packages/ask-marcel/README.md`](packages/ask-marcel/README.md), section Package. The hooks of the repository are in `.githooks/`:

```bash
git config core.hooksPath .githooks
```

## License

MIT, see [LICENSE](LICENSE).
