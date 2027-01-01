# ask-marcel

The command line and the build of `ask-marcel`, a skill for coding agents that makes a daily action plan and unsent reply drafts from Microsoft 365. The text of the skill is in [`skills/ask-marcel/`](../../skills/ask-marcel/) of this repository.

The skill uses two tools for Microsoft 365: `ask-marcel-office-sync` (the local markdown store) and the `ask-marcel-office-read` / `-write` commands. Each other source is a plugin file.

The skill goes to the user as one zip for each platform (Windows x64, Linux x64, Mac Apple Silicon) with every tool inside one program, so the machine needs nothing else (see [Package](#package)). The plugins are files that the user writes in the workspace: the package holds no plugin, only the format (`references/plugins.md` of the skill text).

## Install

Bun 1.4.5 or newer.

```bash
bun install
```

From the root of the repository (the root hooks run the hooks of this folder):

```bash
git config core.hooksPath .githooks
```

## Use

```bash
bun run src/main.ts plugins --workspace <folder>
bun run src/main.ts plugins --draft <name> --workspace <folder>
bun run src/main.ts plugins --catalog [<name>] --workspace <folder>
bun run src/main.ts plugins --refuse <name> --shown <fingerprint> --workspace <folder>
bun run src/main.ts plugins approve <name> [<name>]... [--shown <fingerprint>] --workspace <folder>
```

`plugins` lists the plugin files of `<folder>/.marcel/plugins` as one JSON document on stdout: `plugins` (each valid plugin), `invalid` (each invalid file with the reason), `research` (each plugin with a `## Research` section, except a rule plugin: `name`, `kind` and the text of the section) and `rules` (each rule plugin, by name: `name`, `steps`, `rules`, the text of its `## Rules` section, and `map`, the text of its `## Map` section or `null`). Each plugin also has `hash` (the first 12 characters of the SHA-256 of its file: the run gives it back in its receipt), `proof` (the text after `- **Proof:**` in the file, or `null`) and `always` (`true` with the front matter line `always: true`). `noProof` names each rule or agent plugin with no Proof line. The folder decides: each `.md` file in `plugins/` is a plugin, and it is on. To turn a plugin off, move its file out of `plugins/`. The program reads no plugin file out of `plugins/`. The file name is the plugin name (`tickets.md` is `tickets`). A file name that is not lower-case letters, digits and hyphens with a letter first makes the file invalid, `README.md` and `_draft.md` too: the reason tells the owner to rename the file, or to move a file that is not a plugin out of `plugins/`. An old `name` or `enabled` line is ignored. A rule plugin (`kind: rule`) needs `steps` (one or more of `triage`, `research`, `decisions`, `write` and `plan`, with commas) and a `## Rules` section. `run`, `output`, `timeout_minutes` or `command` makes it invalid: a rule starts no program. The researcher agent gets the `research` list in its brief. A workspace with no plugins folder has no plugins. With no `--workspace`, the workspace is the current folder. Logs go to stderr.

`plugins --catalog` lists the plugins of [`catalog/`](../../catalog), which are inside the program: the card of each one, `here` (`on`, `waits`, `refused`, `draft`, `switched-off` or `no`) and `match`. `plugins --catalog <name>` writes the text of one into `.marcel/plugins-draft/` and prints what `plugins --draft <name>` prints, with two more fields: `isOn` (exactly this text is on already) and `toFill` (its table has an open row). It switches nothing on. The field `catalog` (in the list: `match`) compares the text on the disk with the one in the program: `unchanged`, `own-table` (only the rows of `## Map` differ) or `other-text`. It refuses a name that is not exactly in the list, a workspace with no `.marcel/memory/`, a name with a plugin in `.marcel/plugins-off/`, and it never writes over another text in `plugins-draft/`. When a plugin of this name in `plugins/` has rows of the owner, they go into the new text; when they do not fit its columns, it refuses.

```bash
ask-marcel update [--skip <version> | --off | --on]
```

`update` tells if there is a newer version of Ask Marcel. It installs nothing. It prints `installed`, `newest`, `isNewer`, `page` (the release page), `zip` (the file for this computer, or `null`), `steps` (what the user does), `checks` and `checkedOn` (the day of the last answer of GitHub; a try that failed does not change it). `--skip` keeps "not this version", `--off` stops the checks, `--on` starts them again.

- **The check.** `paths` starts it in the background (`update --check`) and does not wait, so its news come with the next `paths`: the field `update` has the version that the user did not hear about yet. At most one check a day for each user of the computer, also after a failure, and also when `update` asks. Three words can ask again: `--line` and `--ask` (one time a day for both together), and `--now`. It ends after 5 seconds, and it is silent with no network, behind a proxy that refuses it, or with an answer of another form.
- **The request.** One GET of [`latest.json`](../../latest.json) on `raw.githubusercontent.com`. It has no data about the user, the company or the version in use. GitHub sees the internet address of the computer, as at a download.
- **The file.** Exactly `{"format":1,"version":"test-1"}`, at most 200 bytes, no redirect. Any other form counts as no news. It has no free text, so no text from outside reaches the agent, and the address of the page comes from the program. Installed programs read this file for years: never change its form, make a new file for a new one.
- **The order.** `test-1` < `test-2` < `test-10` < `0.1.0` < `0.1.1`. The name of a build is `release` in `package.json`, and `VERSION.json` has it too. A version before `test-2` has no check.
- **The answers.** `%LOCALAPPDATA%\ask-marcel\update.json` on Windows, `~/.local/share/ask-marcel/update.json` on Linux and Mac. After `update` told about a version, that version is quiet for 7 days. A quiet day that is further away comes from a wrong clock and does not count. `paths` alone starts no quiet days, so a scheduled run uses none up. When the file cannot be read or written, there is no check. A damaged file counts as `--off`. A damaged `update.lock` beside it makes `update` fail with `busy` for ten minutes; then the next start removes it.
- **`update --ask`** is for the question at the end of a run with the owner. It prints `question`: the fields of `update`, or `null`. It looks and waits like `--line`, with the same note for the day, because the check of `paths` can be cut or not back yet. It starts no quiet days, because a run that then cannot ask would use them up. `update --later <version>` starts the 7 days: the owner heard the question and said later, or he has the steps. After `--skip`, after `--off`, in the quiet days and when something fails it is `null`, with exit code 0.
- **`update --now`** is for an owner who asks if there is a newer version. It asks GitHub each time, also after `--off` and after a check of the same day, for 5 seconds at most. It prints the fields of `update` and `looked`: `false` when GitHub gave no answer now. Then nobody may say that there is no newer version.
- **`update --line`** is for the last message of a scheduled run, which has nobody to answer. It prints `line`: one sentence on the newer version, or `null`. When no answer came today, it asks by itself and waits, one time a day at most (`runTriedOn`): an AI app can end the check in the background right after its note `triedOn`. So there are two requests on such a day at most, when the owner does not ask. The sentence comes one time a day for each version (`named` and `namedOn` in `update.json`), and starts no quiet days: the question in the next run with the owner still comes. In the quiet days, after `--skip` and after `--off` it is `null`. It is also `null` when something fails, with exit code 0. For the check it waits 5 seconds at most.
- **No check at all** from the source code, or with `ASKMARCEL_UPDATE_CHECK=off` in the environment, for example by a rule of the company. A company proxy that opens the secure traffic can make the check fail: then the user hears nothing.

After a release is public, one pull request changes `latest.json` to its name, and `release` in `package.json` to the name of the next build. `scripts/latest-file.test.ts` fails when the next build is not newer than the file. When the whole pull request is forgotten, `build-package.ts` stops: GitHub has a tag with the name of `release` already, on another commit. Only a build with `--dirty` does not look. One time a day, the job `latest` of `branches.yml` goes red when a release is public for more than a day and `latest.json` does not name it, or when the file names a release that is not public. It blocks no pull request.

```bash
bun run src/main.ts check --workspace <folder> [--store <folder>]
```

`check` tells if the workspace is ready for a run, as one JSON document: `ready`, `oldWorkspace` (the path of the folder `.auto-chef/` when it is there beside `.marcel/`; `ready` is then false, and the owner compares the two folders: no command copies, moves or deletes one of them; else `null`), `storeSetUp` (`false` when the ask-marcel-office-sync store has no source yet: the skill runs `store-setup` first; a source is a top folder of the store that is not a dot folder, not a `_` folder and not `Picked`, so `check` reads no private file of ask-marcel-office-sync), `ownerNow` (the `day`, `weekday` and `time` of the owner now, with the `zone` and its `zoneSource`, as in the plan: the clock of a server can be on another day), `setUp` (`false` when the workspace has no `.marcel/memory` folder: a new workspace, so the skill starts its first-run questions), `missingTools` (`ask-marcel-office-sync`, `ask-marcel-office-auth`, `ask-marcel-office-read` and `ask-marcel-office-write` must be in the folder of `ask-marcel.exe` or on the PATH), `tools` (each tool found, with its `path`, its `place`, `package` or `path`, and its `version` from `VERSION.json`, or `unknown` for a tool that only the PATH has), `missingMemory` (`.marcel/memory/folder-rules.md` must exist), `itemsUnread` (only when `.marcel/items.json` cannot be read, with the reason; `ready` is then false, because no plan can come) `invalidPlugins`, `noProof` (the list of `plugins`; it does not change `ready`), `overLimit` (each file that a run reads at its start, over its size limit, with `size`, `limit` and `unit`: `feedback.md` 12 KB, `mail-style.md` 10 KB, `profile.md` 3 KB, `follow-ups.md` 8 KB, `decisions.md` 8 KB, `key-dates.md` 6 KB, each plugin file 5 KB, all plugin files 50 KB, with 1 KB = 1,024 bytes, and `folder-rules.md` 50 lines; a file over its limit does not change `ready`: phase 1 runs, and the clean-up is the first question of phase 2; `check --accept <file>` writes the owner's yes to the size of now into `.marcel/accepted-sizes.json`, and the file is in the list again when it is more than a quarter larger, or, for one file, over 48 KB), `staleFollowUps` (each open row of `follow-ups.md` with a `Since` day older than 60 days; `check` never closes one) and `missingResearchTools` (the `command` of a tool plugin that is not on the PATH, with its plugin name). A missing research tool does not change `ready`: research tools do not stop the daily run. `store` gives `megabytes` (the size of the store, `0` with no store, `null` when it cannot be measured), `pruneDays` (the size limit of `store-prune`, or `null`) and `keptSkip` (the kinds of source that `<store>/.sync-settings.json` keeps out of each prune, for example after a hand run of `ask-marcel-office-sync update --prune-older-than <n> --prune-skip <kinds>`: the size limit then does not cover them; ask-marcel-office-sync 0.4.0 uses a kept skip also without a kept number, and keeps it when a new number comes, and `[]` when there is none). They do not change `ready`. The skill runs it at each start and asks the owner for each thing that is missing.

```bash
bun run src/main.ts collect --workspace <folder> [--store <folder>] [--out <file>] [--complete] [--unattended]
```

`collect` updates the sources of a run, one after the other (a script plugin can ask to run beside the others):

1. `ask-marcel-office-sync update --out <store> --keep-runs 30` updates the Microsoft 365 store. Each ask-marcel-office-sync command of ask-marcel keeps the run folders of the store (`_runs/<stamp>/`, with the problem files) 30 days, not the 7 days of ask-marcel-office-sync. For a store that a version before 0.3.0 made with every To Do list, `collect` adds `--todo-lists all` one time, so that each later update also takes the lists made since (`.marcel/todo-lists.json` holds that it was given). It does not when `store-setup` named single lists, or when the store has no record of a `store-setup`. On a store with no source, `ask-marcel-office-sync update` does nothing, so `collect` does not start it: the store row is `failed` with "the store is not set up: run store-setup first", and `ok` is `false`. The default store is `<folder>/.marcel/store`. The time limit is 34 minutes: 30 for the copy, and 4 for the look for new places after it.

   ask-marcel-office-sync ends an update by itself after 29 minutes when it does not run in a terminal. What is left waits for the next update, and the exit code is 3: `collect` counts it as done, so that the plan goes on. When mail waits, its row also has `notComplete`. When `collect` must stop it all the same, the reason of its row names the source and the item that it was at (`src/domain/stop-place.ts`).

   When the last complete update started less than 2.5 hours ago, `collect` adds `--only mailbox,calendar,chats,todo --time-limit 8`: the other sources are fresh enough. The update then ends by itself after 8 minutes, and `collect` stops it after 10. The complete update runs as before with `--complete`, with a new time zone or a new choice of To Do lists, while the first copy misses a source, and while one of these four kinds fails since the last complete update. It also follows a small fetch that did not end well, or that met a problem that the last complete update did not have: the plan names the problems of the complete update only. A conversation that is partly read (`waits` is `conversation` or `file` in its row of the problem file) is no such problem: a complete update would only read on in it. Mail that the small fetch did not come to (`not-read`) is one, because it can be new.
2. With a size limit (`.marcel/store-prune.json`, see The size limit of the store) and a store update that is done, `collect` writes the keep list and runs `ask-marcel-office-sync prune --older-than <days>` with the kept folders and the keep list. Its row is `prune`. With no limit, or after a store update that did not end well or a busy store, no prune runs. A limit that cannot be read, or a keep list that cannot be written, gives a failed `prune` row, and no prune.
3. Each `script` plugin starts its `run` command in the workspace folder. The command is split at runs of spaces and starts with no shell. Double quotes keep one argument with its spaces (`run: "C:/My Tools/sync.exe" --since 2d`). A `run` with a quote that is not closed makes the plugin invalid: "run has a quote that is not closed". The time limit is 15 minutes for each plugin, or the `timeout_minutes` of the plugin file (a whole number from 1 to 120). A plugin with `every_hours: <n>` (1 to 168) is started only when its last run began `<n>` hours ago or more (10 minutes less count as on time), when it failed, after a new yes of the owner, and with `--complete`. `.marcel/plugin-times.json` holds the last run of each such plugin. The plugins run one after the other. One with `side_by_side: <word>` runs beside them: plugins with the same word one after the other in the order of their names, different words at the same time, three plugins at most. Two plugins with the same `output` folder, or one inside the other, never run together.

Each time limit is hard. At the limit, `collect` stops the program and each program that it started (`taskkill /T` on Windows; on Linux and Mac `ps`, SIGTERM, and SIGKILL 2 seconds later), and continues with the next source in a few seconds, also when one of them lives on. A process that left the tree (its parent ended) is not found. When a program ends by itself and leaves a process that keeps its output open, `collect` waits 2 seconds, takes the exit code, and does not stop that process.

When `collect` itself is asked to end (Ctrl+C, SIGTERM or SIGHUP), it stops each plugin that runs now in the same way, starts nothing new, and ends by the same signal. It writes no result, so the run stays open. With `nohup` it goes on when its terminal closes.

A check of the sign-in and a run of `ask-marcel-office-sync` are not stopped: they go on to their own end. A sign-in that is cut can cost a new one, and `ask-marcel-office-sync` has no clean stop: it ends in the middle of its work, and its next run repairs that. The next `collect` waits for the sync that still runs. The time limits of `collect` end with it, so such a sync then runs as long as it needs. Ctrl+C in a terminal is another case: the terminal sends it to these programs too. So does a stop that is sent to the whole process group (`kill -- -<group>`).

Two cases leave plugins that go on, and the next `collect` can start the same plugin beside them:

- SIGKILL (`kill -9`, or a computer with no memory left): no program can catch it.
- On Windows, only Ctrl+C is a request. The Task Manager, or an AI app that ends its command, ends `collect` at once. The program that it started ends with it, also a sign-in or a sync, but what this program started can go on.

On Mac, `collect` does not hear SIGHUP, because the system does not tell if `nohup` was used.

`collect` prints one JSON document. With `--out <file>`, it also writes the document to that file, in UTF-8. Use `--out`, not the `>` of a shell: Windows PowerShell 5.1 damages the letters that are not ASCII. While a collect runs, and after one that stopped, the file is not a collect summary, so no other command reads an old one.

| Field | Value |
|:---|:---|
| `ok` | `true` when the store was updated. The cursor of a run moves only then. |
| `startedAt` | The start time of the collect, in UTC. |
| `endedAt` | The end time of the collect, after the last source, in UTC. `done` moves the cursor to it, so that a file that this collect wrote is news in this run only. When another program updates the store at the end of the collect, it is a time just before that update started: its news can then come two times, and is never lost. |
| `restAsOf` | Only after the small fetch: the start of the last complete update, in UTC. Files, Teams, sites and the other sources are as old as that. `plan` writes it in the line "Data as of", and the digest of `changes` in the words for the owner when nothing is new. `done` keeps it in `state.json` beside the cursor: for these other sources, `changes` then takes it as the border and not the cursor. So a late post in a group inbox stays news, and a Planner card that the owner wrote gets its mark. A border that cannot be read is the earliest one: it never hides news. |
| `storeBusy` | `true` when a store sync runs (see `store-setup --background`): `collect` does not start `ask-marcel-office-sync update`, the store row is `busy`, `ok` is `false`, and the exit code is 3. The run makes its plan from the store as it is, and `done` keeps the cursor. |
| `sources` | One row for each source: `source`, `status` (`done`, `failed` or `busy`), `seconds`, and `reason` for a failed or busy source (the last line of its output, or its time limit). |
| `signIn` | The check of the sign-in before the sources (`ask-marcel-office-auth login --keep-alive`). It renews the sign-in when it is close to its end, with no password: a browser window can open for some seconds. `status` is `ok` (with `renewed` and `endsAt`), `needs-owner` (Microsoft can ask for the password or the second factor: only the owner can sign in), `needs-browser` (the computer has no browser for the sign-in: the `reason` names the command that installs one) or `not-checked` (no network, a store sync that runs, or an auth tool with no such option), with a `reason`. It never stops the collect and never changes the exit code. |
| `agentPlugins` | The names of the `agent` plugins. `collect` does not start them: the agent of the skill obeys their rules. |
| `pluginSeconds` | Only when plugins ran side by side: the seconds from the start of the first one to the end of the last one. The sum of their rows is more. The plan names this time. |
| `restingPlugins` | Only when a plugin was not started because its `every_hours` are not over: its `name`, `dataOf` (the start of the collect of its last good run, or `null`), `next` and `isStopped` (its last run passed its time limit). It changes neither `ok` nor the exit code. `plan` writes a line for each one. |
| `waitingPlugins` | Only when a plugin waits for the owner's yes: its `name`, `why` (`new` or `changed`) and the `files`. `collect` did not start it. It changes neither `ok` nor the exit code. |

While a plan is made, `.marcel/open-plan.json` says so: `collect` writes it, and `done` of the same run removes it. A background update steps aside then. A collect that fails puts the entry of an earlier plan back. It keeps no other run out, and it counts for 2 hours at most, so a plan that was left open holds nothing back for long.

When an update of the copy runs already (a background update, or one that somebody started by hand), `collect` waits for its end, 15 minutes at most, and never stops it. Then the small fetch is mostly enough. It does not wait for a set-up of the store: that can take hours, and the run uses the store as it is (`storeBusy`).

ask-marcel-office-sync exit code 3 (the update finished and some items failed) counts as done: ask-marcel-office-sync tries the items again in the next run. A failed plugin does not stop the other sources.

```bash
bun run src/main.ts background --workspace <folder>
bun run src/main.ts background on --days mon-fri --from 07:00 --to 17:00 --workspace <folder>
bun run src/main.ts background pause --until <YYYY-MM-DD> --workspace <folder>
bun run src/main.ts background off --workspace <folder>
```

`background` updates the copy with no plan, with no AI and with no plugin. One start of it is `background --tick`. A job of the computer starts it (below).

- **The answer of the owner** is in `.marcel/background.json`: the days, the hours (both ends count, in the zone of the plan) and the pause. `on` needs the three words on the hours the first time. Later, `on` alone takes the old ones and ends a pause. `--until` is the day on which it goes on. `off` is kept too, so that nobody asks again.
- **One start** does nothing outside the hours, in a pause, or while a plan is made. Else it is a complete update when the last one started two hours ago (110 minutes, for a start that comes early), and mail, calendar, chats and tasks in between. It prints `result` (`done`, `failed`, `busy`, `off`, `paused`, `outside-hours`, `plan-open` or `needs-owner`), and `kind`, or `cause` (`sign-in`, `browser` or `other`) and `reason`. Exit 1 = `failed`.
- **The sign-in.** When Microsoft wants the owner, no window opens by itself until he signed in. `sign-in-asked.json`, in the folder of `background-job.json`, has the time of the request and the end of the sign-in at that time. Another end, in `ask-marcel-office-auth status`, means that he signed in. This holds for all work folders and for `collect --unattended`. The update looks again after 4 hours. It looks at once after an update that worked, for example the one of a plan, and after `background on`. A window can also bring nothing, with no word that a person is needed: the page stays empty or slow, or somebody closes it. The log has `hadWindow` then. After two such windows, the next one waits 8 hours, so at most two a day come: three on the first day, and with hours of more than 16 a day. The update goes on in this time while the sign-in is good, and at once after a sign-in by hand. A check that opened no window, for example with no network, counts for nothing. The windows of all work folders count together.
- **What it writes in Microsoft 365.** No mail, no event and no task. For slides or an `.rtf` file in a new mail or group post, it puts a copy in the folder `.ask-marcel-temp` of the owner's OneDrive to make a PDF, then deletes it. When that delete fails, the copy can stay there. ask-marcel-office-sync does the same at each other update.
- **The log** `.marcel/background-log.json` has the last 40 updates: time, kind, result, seconds, and a reason in words of this program. No name and no text of Microsoft 365 is in it.
- **The state** (`background`, and the answer of `on`, `pause` and `off`): `state` (`never-asked`, `off`, `paused`, `outside-hours`, `waiting` or `running`), `hours`, `zone`, `pausedUntil`, `lastGood`, `last`, `stopped` and `job` (`there`, `missing`, `not-needed`, or `not-possible` where this computer cannot have one).
- **When it stopped working**, `stopped` has one sentence for the owner, and the plan shows it under its title: at once when only he can help, else after three failures with no good update between them. The plan leaves out a reason of the sign-in when its own collect looked at the sign-in.

An update that read nothing (each source that it asked for fails as a whole, for example with no network) is `failed`, though the sync tool ends well. One source that fails beside others that work is no failure, and it makes no complete update before its time: the next plan names it. After a complete update that read nothing, the next start is a complete one again.

`stopped` counts from the last update that worked, `background on` or the end of a pause. A sign-in that needs the owner counts at once, until an update works (also the one of a plan) or a later start finds the sign-in good. Any other failure counts from the third one on.

**The job on Windows.** One task for the user, "Ask Marcel background update <id of the user>", starts `background-job` each 30 minutes through `conhost --headless`: with no window, no admin rights, also on battery. It starts `background --tick` in each work folder whose owner said yes, one after the other. Only the program of the package makes it, never the source code.

**On Linux**, the job is a timer of systemd for the user (`~/.config/systemd/user/ask-marcel-background.timer` and `.service`), and **on Mac** a launch agent (`~/Library/LaunchAgents/com.ask-marcel.background.plist`): at each full and half hour, with one late start after a sleep, while the user is signed in. On Linux, it ran for one day with version 1.0.0. There is no report from a Mac yet. On Mac, `off`, a hold and a new program stop an update that runs; on Windows and Linux it goes on to its end.

- `background on` makes the job or makes it again, and `background off` in the last work folder deletes it. In a pause it stays and does nothing. When the computer refuses the job, `on` fails with the reason, and the update stays off. `on` needs the copy in `.marcel/store`.
- `background-job.json` in `%LOCALAPPDATA%\ask-marcel` (Windows) or `~/.local/share/ask-marcel` has the work folders and the program that the job starts. When that is another program after an update of Ask Marcel, `paths` makes the job again.
- `background-job --hold` comes before a program is replaced in its place: it takes the job away and waits 90 seconds at most for the update that runs. Exit 1 with `busy` = it still runs: start the command again. The next `paths` makes the job again.
- When nobody used Ask Marcel for 14 days, the job switches the update off in each work folder, with `restedAt` in `.marcel/background.json`, and goes away. The days count from the time in `last-use.json`, beside `background-job.json`, or from the end of a pause or a later `on`. Each `paths` writes that time, also the one of the morning plan. It writes it in `.marcel/last-use.json` too, when that work folder has a background update, because an AI app can refuse a write outside the work folder. The latest one counts. With no such file, or with a time in the future, the job writes the present time, and the 14 days begin there. `paths` then has `background`, one sentence for the owner, until `background on` or `background off`.
- Each start leaves its time in `.marcel/background-start.json`, also when it had nothing to do. When a whole working day of the hours went by without a start, `collect` starts the job once. If still no time comes, `stopped` and the plan say so.

**What was seen so far.** On one Windows computer, the set-up gave no warning, and a first update came by itself. On Linux, it ran for one day with version 1.0.0 and a real account. There is no report yet of the window that renews the sign-in by itself: whether it takes the keyboard from the owner, and whether it closes each time. To switch it off: "Ask Marcel, switch off the background update", or `background off`.

A source of the first copy with a wrong name gets its last try from the collect of a plan, never from a background update: only that plan can name it.

```bash
bun run src/main.ts changes --collect <file> --workspace <folder> [--store <folder>]
```

`changes` finds what changed in the store after the cursor of the last good run. `<file>` is the JSON that `collect` printed: the run folder is named after the start of that collect, as for `done`. It compares the message index of the store (`Mailbox/_meta/messages.jsonl`) with the snapshot that `done` kept, and it reads the dates of the other notes of the store. The notes of `Picked/` (the items that `ask-marcel-office-sync get` writes for the research of a run) are not news.

- A new message from another person is news. A message that the owner sent or saved as a draft is an owner change.
- A message that moved to a different folder, or got a new flag, category or importance, is one owner change with the old and the new value. The key of a message is its `internet_message_id`, so a move is not a new message.
- A message that is no longer in the index is a removal (an owner change).
- A file in the `output` folder of a script plugin with a date after the cursor is news of that plugin (`source: plugin`). An output folder that is not there gives no news.
- A note of the store (`.md`) with a date after the cursor is news. `changes` does not read `Mailbox/` (the index gives the mail; for a file that comes late, see the next line), `_archive/`, `_meta/`, `_inline/`, `_sync-report.md`, `_index.md`, `_board.md` and the dot files. A prune writes an index or the board of a plan again, and a unit that a prune deletes is not on the disk any more: so no pruned unit of any kind is news or an owner change.
- A file of an older mail (an attachment, or a file that the mail links to) is news one time when it comes late. `.marcel/missed-files.json` keeps each file of a mail that a problem file of the store names. The file came when its card in `Mailbox/` has a text, or a link to the file, in place of the reason, and the last full update does not name it. The row has `cameLate`, and the digest says it. After a closed run told it, the file leaves the list, so a card that is written again is no news. A linked file whose name the problem file does not know comes with no such line. A card that cannot be read, as when another program holds it, says nothing: its file waits on the list until a run can read the card. A list that cannot be read stays as it is, and only the news of that run is lost.
- `changes` gives every change after the cursor, with no cap. After a holiday the digest is longer, and nothing is left out.
- On the first run (no `.marcel/state.json`), the store is the baseline: nothing is news. `since` is then 2 days before the run, for the sources that the skill reads live (the chats).

- A change that the skill made itself is not news and not an owner change: `changes` leaves out each change that a line of `.marcel/writes.jsonl` names, and counts them in `ownWrites`.

### A workspace with the old folder name

Before the first release, the workspace folder was `.auto-chef/`. Each command, except `--version` and `paths`, first gives it the name `.marcel/`, one time:

- Pause the scheduled tasks of the old version first, and change their sentence (the steps are in [`docs/new-versions.md`](../../docs/new-versions.md#from-a-version-with-another-name)). Else an old run stops with an error at each start (see the file below).
- It moves nothing while a store sync, an update of the store or a write batch runs, and when Windows refuses the rename because a program has a file of the folder open. The command then stops with `failed at moveWorkspace` and the reason. The same command, started again, does the move.
- It leaves a small file with the name `.auto-chef`. A program of the old version cannot read a folder there or make a new one, so it stops and changes nothing. Delete the file when no old version runs any more.
- It changes the paths into this folder (`.auto-chef/...` at the start of a path, or after the full path of this workspace) in the `.json` and `.md` files that the program or its agent reads a path from: the folder itself, `context/`, `memory/`, `plugins/`, `plugins-off/` and `writes/`. A sentence that only names `.auto-chef`, and a path into another folder, stay.
- Your texts of before are in `.marcel/archive/rename-<time>/`, one folder for each move, at the same path. The state of the program (`writes/` and the files of the folder itself) has no copy there: an old write batch could do a change a second time.
- `check` gives `moved` until the skill showed it to the owner and deleted `.marcel/moved.json`, whatever command moved the folder: `page` (`GO-BACK.md` in that folder, with the lists and the way back) and `look`, the files to look at: they still name `.auto-chef`, or they are no UTF-8, or they are scripts of approved plugins. The program does not change these places.
- A move that was cut off goes on at the next start.
- A plugin whose text changed so waits for a new `plugins approve <name>`. The others keep their yes.
- When both folders are there, it changes neither, and only `check` runs. Each other command stops: it would answer from one half of the data.
- A week plan `auto-chef-plan-<day>.md` keeps its name. The plan of the same week goes on in `ask-marcel-plan-<day>.md`, with the notes and the days of the old file.

It deletes no data.

### The write log `.marcel/writes.jsonl`

The skill adds one line for each write that it makes (a draft, a mail move, a task). `write apply` adds the lines of the writes of a batch, and `write undo` the lines of the items that its undo put back. One line is one JSON object:

```json
{"at":"2026-11-30T09:15:00Z","kind":"mail-moved","key":"<SE1PPF10@example.com>","folder":"Archive"}
```

| Field | Value |
|:---|:---|
| `at` | The time of the write, in UTC. Required. A line with no time is skipped. |
| `kind` | What the skill did, for example `draft-created`, `mail-moved`, `task-added`. After an undo: `mail-moved-back`, `task-removed`, `task-changed-back`, `calendar-draft-removed`, `calendar-draft-changed-back`. |
| `key` | For a mail or a draft: its `internet_message_id`. `changes` leaves out the mail change with this key. |
| `path` | For a note of the store (for example a To Do task): its path from the store folder, with `/`. |
| `id`, `batch`, `runId` | From `write apply` and `write undo`: the Graph id of a task or a calendar draft, the batch, and the run id of the write tool. |

Only a line with `at` after the cursor counts. A line that is not JSON is skipped. The kinds of `write apply` are `mail-moved` (one line for each message that moved, with `key` and `folder`), `task-added`, `task-changed`, `calendar-draft-created` and `calendar-draft-changed` (with `id`). The kinds of `write undo` are `mail-moved-back` (one line for each message that came back, with `key` and the `folder` of before), `task-removed`, `task-changed-back`, `calendar-draft-removed` and `calendar-draft-changed-back` (with `id`).

`changes` writes `.marcel/runs/<stamp>/changes.jsonl` (one row for each change) and `.marcel/runs/<stamp>/digest.md` (the counts, then the changes grouped by UTC day under `### YYYY-MM-DD`, news first). It prints one JSON document: `stamp`, `baseline`, `nothingNew` (nothing changed: the skill stops the run with no plan), `since` (the cursor: the skill reads the live sources from this time), `news`, `owner`, `badLines` (lines of the index that are not a message), `ownWrites`, `extensionBaseline`, `changesFile`, `digestFile`, `noAccess`, `noAccessWhole`, `noAccessUnread`, `noAccessGap`, `noAccessFile`, `emptied` (only when there are some: the mails that left Deleted Items for good, which are not owner changes; the folder is found as for `draft-deleted` of `diff`) and `pruned` (the mails that left the message index because ask-marcel-office-sync pruned them: with a size limit, a removed mail older than the limit minus one day; they are not news and not owner changes, and they do not change `nothingNew`), `inboxFile`, `inboxThreads`, `pluginsChanged` (each rule and agent plugin that is `new`, `changed` or `removed` since the last receipt `.marcel/plugins-applied.json`, by its hash; empty with no last receipt, so the first run after the update is a baseline) and `alwaysDue` (the plugins with `always: true`). `dueItems` is there only when nothing is new, no run of this day of the owner made a whole plan (one that stopped in the middle does not count), and open items are late or due by the next working day (their `due` or their `deadline`): their numbers. `nothingNew` is then `false`, the digest starts with "A new day", and `done` waits for the plan. `plan` then compares its text with the newest `plan-text.json` of an earlier day. One time for each run (`old-words.json` in its folder), it refuses a sentence that names a day ("today", a weekday, in 11 languages) and stands there too, the same summary, and the same `doneSinceLastPlan`. After that it writes the plan and names them in `oldWords`. It does not look at the sections of plugins. It is also `false`, with no `dueItems`, when the items cannot be read. With a plugin in `pluginsChanged`, `digest.md` starts with "Plugins changed since the last run: read them again". `changes` also writes its summary to `.marcel/runs/<stamp>/changes-summary.json`, for `done`. A size limit that cannot be read stops `changes`.

`changes` also writes `.marcel/runs/<stamp>/inbox.json` (`inboxFile`): the Inbox threads of the store at the end of the collect (`at`), for the folders with the role `inbox` in `memory/folder-rules.md` (`folders`), the newest first (`threads`: `note`, `subject`, `last`). A thread is one thread note with a message in such a folder. It is the work list of the mail clean-up, and `plan` checks the clean-up counts against it, so a store sync during the run does not change the check. `inboxThreads` is null when `folder-rules.md` names no folder with the role `inbox`.

Before ask-marcel-office-sync writes over a note that is not as its last run left it, it puts a copy into `<store>/_archive/`, because somebody may have written there. It counts these notes in `changed_notes` of `<store>/.last-update.json`, for its last run only. `collect` reads this after each run that it starts, and keeps it 7 days in `.marcel/changed-notes.json`. For these days, the header of each plan gives the count and the folders of the copies ("Copies of notes that somebody may have changed"). With a size limit it also says until which day all of them stay: a prune looks at a folder of `_archive/` by the day in its name, and leaves a copy that can hold own words there. An older ask-marcel-office-sync does not count, and then there is no line. A prune moves an old file that somebody changed to `<store>/_archive/kept/` and counts it in `kept_notes` of the same file. `collect` and `store-prune` keep this too, 7 days from its `run`, in `.marcel/kept-notes.json`, and the header has a line of its own ("Old files that the clean-up of your copy did not delete").

A source that fails as a whole does not stop the update of the store: the other sources go on, and `collect` ends well. `changes` finds it in the problem file of the last full update (`at` in `<store>/.last-update.json`): the row with `list` `failed`, the name of the source as its `item`, and a `message` that starts with `failed at`. It gives the names in `failedSources` (only when there are some), and a section of the digest for the owner, also in a run with nothing new. The header of each plan has one line for each: "Not updated: Chats, since 2026-12-01 16:00. Reason: ...". It says "or earlier" when the source failed already at the first look, or when an earlier update gave it up (`given-up` in a problem file that the store still has) and a later one names it again, unless a change file in between has a message of that chat. It does not say so after an update that this version of `ask-marcel` read in between: that one asked for the source again, so it worked then. The reason is in plain words (no network, Microsoft is busy, Microsoft refused the access, sign in again); the digest keeps the raw text. A library, a channel or a chat that fails as a whole has no `failed at` row, but a row of its own ("its documents could not be listed", "its posts could not be listed", "its messages could not be read"): the line names it with its source, or only the source when all its parts fail for one reason. The parts that the state files of the store do not list have a line of their own too: a mail folder, the folders inside a mail folder, the search for mail that an older version did not copy, and the list of your meetings (`_agenda.jsonl`). A part with a cause in words that this version does not know ("its ... could not be read") has a line with its name ("Budget, part Red"), so no new kind of part stays silent. A single file that fails has no line, and neither has a section of a notebook or one SharePoint list, because their rows do not tell them from a page. After five lines comes a count ("and 12 more"), in the digest after thirty. When each source fails for one reason, there is one line: "Nothing was updated". The line goes when the source works again. A source that the owner stopped, so that its folder is gone from the store, does not "work again", and neither does a part with a row on the list `given-up`, nor a chat or channel that refuses the owner now (`no-access`), nor a source when each part of it does, nor a chat that no update read since it failed, because the owner left it (it is still in the list `retry` of `Chats/.sync-state.json`): the digest says nothing of it. `nothingNew` is false when the last plan does not name the sources that fail now, or when it is more than a week old while one fails. `.marcel/failed-sources.json` keeps the times and what the last plan said. An update that stops before its end, as with no sign-in, changes nothing in it. Neither does an update that could not write its problem file, as with a full disk (`problems` is `unwritten` in `.last-update.json`): no source works again then, and no chat or channel counts as opened. The items of a source that works again come as news, however old they are. For the chats that is the day note, of which a run reads only the messages after `since`. So `nothingNew` is false until a run that read them closed, and again after a scheduled run that the owner did not continue. While each chat refuses the owner, fails or was not read, this waits: it comes when one of them works. The digest gives the earlier time up to which the chats were read when the notes do not tell (see below), or when a run must read them again.

A conversation that is too large for one update waits, and so does the mail that an update did not come to. The update ends well (exit code 3), and only its problem file names them: a row of the mailbox or of a group with the field `waits`. `changes` gives them in a section of the digest, also in a run with nothing new. The header of the plan names a conversation one time ("Not complete in your copy: the conversation ..."), five in one plan at most, and the others in the next plans. `.marcel/waiting-mail.json` keeps what a closed run told, for 30 days, so a conversation that ends and waits again is no news. Folders and conversations that the update did not come to can hold new mail, so each plan says it as long as it is so: "Not in your copy yet: 5 folders of your mailbox". As long as something waits, the line of the sources in each plan says "done, but some mail waits for the next update". A mail that came as plain text only is not in this list: its note says so. After a small update, the rows of that one count for the mailbox.

A single note that the disk refuses (a program holds it, or the disk is full) does not stop the update either, and the next update tries again. After three runs it tries one time a day only (a day in UTC), so a note that it gave up today counts for the whole day, also when it came in between. When a note failed so in the last full update and in an earlier run of the last 30 days, the header of each plan says it in one line, "Not written to your copy: 3 notes", with up to three names and what you can do. The pages `_index.md`, `_board.md` and `_sync-report.md` are not counted. A run with nothing new makes no plan, so it does not say it.

A store with no mail (a copy of only a site, teams or To Do, or a mailbox that Microsoft refuses for good) gives its news like any other. The digest and the header of each plan say that the mail is not in the copy, and the clean-up of the plan says `none`. The program knows it from the list of the sync tool, which names no mail, and from the folder of the mail, which is not there. A store that has this folder and lost the list of its messages still stops `changes`.

Teams can say that there are more chats and give no way to ask for them. The update names this one time only, in the problem file of its run. So `changes` keeps it in `.marcel/cut-chats.json`, and the digest and the plan have a line on it ("Not in your copy: some chats.") until a run that told it closed, and again after a scheduled run that the owner did not continue. `nothingNew` is false until then.

A collect reads the chats minutes before its end, and one chat can fail alone, so `since` cannot tell which messages of a chat day note are new. The change files of the store name each new message by its id. So the row of a changed chat note has the field `messages`, and the digest gives the same words: `from 08:05 on, first message_id ...` (the time as the note gives it), with the older messages that somebody edited (`and the edited message_id ...`), or `none is new, only the edited message_id ...`, or `none is new, one went`. When the store does not tell, it is `all`: no row for the note, a row with no ids, a line or a file that cannot be read, or a last closed run so old that ask-marcel-office-sync can have deleted a run folder after it. The run can then read a message a second time: the item of a message keeps its `chatMessage` key, so it does not come two times in the plan.

`changes` also writes `.marcel/runs/<stamp>/no-access.json`, from the problem files of ask-marcel-office-sync (`<store>/_runs/<stamp>/problems.jsonl`, version 1, ask-marcel-office-sync `docs/problems-file.md`). It does not read `_sync-report.md`: its form is for persons and can change. A problem file counts when ask-marcel-office-sync wrote it after the cursor (at the first run: each one), so a run that started before the cursor and ended after it counts. Only the `no-access` rows count. `files` has one entry for each shared file that the owner cannot open: `sourceKind`, `source`, `place` (the chat, or the thread note of a mail), `day`, `file`, `messageId` and `url` (`null` when the source does not give it). The same file in more than one problem file is one entry. `whole` has each full Teams chat or channel that refuses the owner (`sourceKind`, `source`, `place`, and `id` when the row has `chat_id` or `channel_id`) one time: ask-marcel-office-sync gives it again in each run, and `.marcel/no-access-whole.json` keeps the places that a run showed (`firstSeen`, `lastSeen`, the end times of a collect). A place goes from that file when the last full update opened it (it gave no `no-access` row for it, and neither the place nor its source failed), or when ask-marcel-office-sync did not give it for 30 days. Then it shows again if it refuses again. `unread` names each line that is not a row of version 1, each problem file that cannot be read, and a store that cannot be listed: `path` (from the store), `line` (for a line) and `why`. `gap` is `true` when the cursor is older than 30 days: ask-marcel-office-sync can have deleted a run folder after it, so the list can miss files. Nothing here stops `changes`. `noAccess`, `noAccessWhole`, `noAccessUnread` and `noAccessGap` give the counts and the gap. A new place in `whole` makes `nothingNew` false and has a section in the digest; the others do not change `nothingNew`. A place counts as told only when a plan named it, that run closed, and the owner continued it when it was a scheduled run (`.marcel/pending-run.json`): until then `.marcel/no-access-untold.json` keeps it, and it is new again in the next run. An older version could count a place as told that no plan named. So when this file is not there yet, `collect` makes it with each known place, and the ones that still refuse are named one more time. Two chats or channels with one name are two places by their `id`. `ask-marcel-office-sync` 0.3.0 gives none: a place that was kept with no `id` takes the one of the chat with its name, and when more than one has that name (also one that failed in the last full update), each is new. The digest gives one line for a name, with the number of chats or channels that have it.

After a store sync that extended a store that had sources (older days, new sources), what that sync added is a baseline one time, not news: `extensionBaseline` counts it. The rule uses the record `.marcel/store-sync.json` and applies to the first run whose cursor is before the end of that sync (or its start, while it runs). A new message received before the first day of the earlier window, a note of a source that the store did not hold at the start of the sync, and a chat day note (`Chats/<chat>/<day>.md`) or a calendar note (`Calendar/<day>/...`) of a day before that first day are a baseline. A group thread note (`Group inboxes/...`) that ask-marcel-office-sync only wrote again is a baseline too: its last post came before the cursor, and no row of a change file after the cursor (`<store>/_runs/<stamp>/changes.jsonl`) names it. This occurs one time after an update that changes the form of the notes. The same rule is for a To Do note: the first update of ask-marcel-office-sync 0.3.0 corrects each due day that was one day early, and moves the note to the folder of its day. Its change file gives a row `moved` with an empty `what`, or no row, so the note is a baseline. A task that changed in To Do stays news. The first update after 0.3.0 counts the completed day of a Planner card in the zone of the store, and writes each note with a wrong day again with no row. Such a card is a baseline when no row names it. The note of a card has no time of its last change, so this needs a store with change files, all of which can be read, and a last closed run so recent that no run folder after it can be deleted. A note that the program cannot check stays news. So does each such note, of any source, when a change file after the cursor has no text: the file is damaged, because `ask-marcel-office-sync` writes none without a row. The same is true for a file with a line that is not a JSON object, because a row can be lost on it: in 0.3.0, a full disk could put two rows on one line. Only a cut end after the last line break does not count: that update was stopped, and the next one gives the row again. The first day of the earlier window comes from the record of the sync before (a sync that ended well, or that has `hasCopied`, gives its window; any other one keeps its own earlier window, and `came` names the sources that it brought all the same), or, with no record, from the day of the oldest message of the store. The items of a source in `came` are judged one by one, as the ones of a source that comes late with the first copy: what changed from two days before the day of its set-up on is news, an old item that is new in the store and that one of these set-ups wrote is only counted, and any other one is shown with a mark. One exception: when the sync added the chats, the messages after the start of the last closed collect are news, because no run read them. With no known zone in the store, they are the messages from the day before on.

ask-marcel-office-sync 0.3.0 mixed two teams with one name in one folder. The first update of 0.4.0 reads the second one again into a folder of its own, for example `Teams/Sales-4f1c09ab`, and its notes stay in the first folder too. An old post that comes a second time is only counted, in `extensionBaseline` and in one line of the digest with the name of the source and the number. It is counted only when the first folder holds a note with the same ids whose last change is as late, and that change came before the start of the last closed collect. Any other note of the new folder is news. Such a folder is no new source, also when a `store-setup` made it.

The update of the copy can write the note of an old file again, or for the first time, for example when 0.4.0 adds what 0.3.0 left out. Such a file stays in the news, after the other changes of the day, with `copiedAgain` in its row and a mark in the digest. One sentence of the digest gives their number. A file (of a library, or one that a meeting, a mail of a group, a post or a chat carried or linked to) gets the mark when no row of a change file after the cursor names it or its item, these change files are there and whole, and the file or its item is older than the start of the last closed collect. A linked file that is newer than the message with the link gets no mark. The mark is a help for the reader: nothing is left out for it.

When the folder of a source has another name than the source, the row of a changed note gives the real one in `sourceName`, and the digest gives it after the path. The name comes from `.sync-state.json` in the folder. With no such file, or a damaged one, there is no `sourceName`.

`changes` also keeps the message index as it read it, in `.marcel/runs/<stamp>/messages.jsonl`. `done` makes this copy the snapshot, so a mail that another run brings into the store before the close is news of the next run. It also keeps the collect of the run in `.marcel/runs/<stamp>/collect.json`: each run writes its collect to the same `.marcel/collect-last.json`, so a session gives its own copy to `done`, `plan` and the other commands.

```bash
bun run src/main.ts done --collect <file> [--plugins <file> | --no-receipt <reason>] --workspace <folder> [--store <folder>] [--no-plan <reason>]
```

`done` closes a run. `<file>` is the JSON that `collect` printed. After a collect with `storeBusy: true`, `done` keeps the cursor, writes nothing, and prints `moved: false`, `cursor`, `previousCursor` (both the kept cursor, or `null` before the first run) and `reason`. Else `done` refuses a collect with `ok: false` (the cursor stays, so the next run reads the same changes again), a collect that ended before the cursor (the cursor never moves back), and a collect with news that no plan told (no `changes` ran for it, or no `plan` after them) when there is another run that is open or that closed last: it can be the collect of that one or of a third one. A run of an older version, which kept no `collect.json`, counts as open too.

`done` refuses the close (exit 1, no file changes, the cursor stays) when the run read changes and made no plan: `changes` writes `needsPlan` in `changes-summary.json`, and then `plan` writes `plan-made.json` as its last file. A run with nothing new, a run that is closed already, and a run that began before 1.2.0 close with no plan. `--no-plan <reason>` closes the run without one, when the owner wants it. The program ignores the reason when the run has a plan or needs none. When another run is still open, it refuses. The receipt keeps the reason (`noPlan`), and the next plan shows it in "Need to know".

Then `done` checks the receipt of the plugins. `--plugins <file>` is the receipt input of the run, `{ "plugins": [{ "name", "hash", "result", "proof" (and "files") or "why" }] }`: one entry for each rule and agent plugin of the folder now, with the `hash` that `plugins` gave when the run read the plugin, and a `result` of `applied` (it needs `proof`), `not-due` or `failed` (each needs `why`). When `<run>/changes-summary.json` says `nothingNew: true`, only the plugins with `always: true` need an entry. `done` refuses the close (exit 1, no file changes, the cursor stays) with "no receipt for: <names>" (no input, or a missing entry), "no rule or agent plugin named: <name>", "changed during the run: <name>" (the hash is not the hash of the file now: the run reads the plugin again and writes the receipt again), or "<name>: applied needs proof" (or "needs why"). A workspace with no rule or agent plugin needs no `--plugins`. `--no-receipt <reason>` closes by hand with no entry, and keeps the reason. `--plugins` and `--no-receipt` together are refused (exit 2). When the cursor is already at the end of the collect (phase 2 with no new collect closes the collect of phase 1 again), `done` checks the receipt in the same way, writes only the two receipt files below, and prints `moved: false` with the reason "the run was closed before: only the receipt is new": the cursor stays, and the message index is not copied again. Else it writes, in this order:

`files` names the files that a plugin left in this run, by a path from the workspace or a full path. An `agent` plugin that is `applied` needs it (`[]` for no file). `done` refuses a file that is not there, that did not change after the start of the collect, or that is named two times. The count of a proof is the length of this list: no other file of the run holds it.

1. `.marcel/state/messages-<stamp>.jsonl`: a copy of the message index, the snapshot for the next `changes`.
2. `.marcel/runs/<stamp>/collect.json`: the collect summary.
3. `.marcel/runs/<stamp>/plugins-applied.json` and `.marcel/plugins-applied.json` (the last one): the receipt, with `at` (the end of the collect), `noReceipt`, `plugins` (each rule and agent plugin with its hash) and `entries`.
4. `.marcel/state.json`: the new cursor (the end time of the collect, or its start for a collect summary of an older version with no `endedAt`) and the snapshot path. This file is written last, so a stop before it leaves the old cursor with its old snapshot.

`<stamp>` is the start time of the collect in UTC (the same folder as `changes`), for example `2026-11-17T08-00-00Z`. `done` prints `moved: true`, `cursor`, `previousCursor` (`null` on the first run), `snapshot`, `collectFile`, `stateFile` and `receiptFile`.

```bash
bun run src/main.ts tidy --workspace <folder> [--delete-archives]
```

`tidy` runs at the end of each run, so that no file of the workspace grows with no stop. It moves the old rows of the memory tables to `.marcel/memory/archive/<YYYY-MM>/<file>`, under the same table header, and it deletes the data that has an expiry.

| Data | What `tidy` does |
|:---|:---|
| `memory/decisions.md` | Moves each row with a `Date` older than 30 days to the archive of its month |
| `memory/follow-ups.md` | Moves each row with the `State` `closed <YYYY-MM-DD>` to the archive of that month |
| `memory/key-dates.md` | Moves each row with a `Date` more than 7 days in the past |
| `runs/<stamp>/` | Deletes the run folders older than 2 days. The one of the last closed run stays, and so does each one that can still be closed, because no later run closed |
| `research-cache/` | Deletes the entries older than 14 days |
| `context/<key>.md` | Deletes each context file of a mail thread that changed more than 90 days ago (the file time). A file that is not `.md` and a sub-folder stay. No archive, and `--delete-archives` has no effect. |
| `writes/<id>.json` | Deletes each write batch that changed more than 30 days ago (the write tool keeps an undo for 30 days) |
| `state/messages-*.jsonl` | Deletes each snapshot that `state.json` does not name |
| `data/<plugin>/` | Deletes the entries older than the `keep_days` of the plugin. A plugin with no `keep_days` keeps its data. |
| `memory/archive/<YYYY-MM>/` | Lists the months older than 12 months in `expiredArchives`. Deletes them only with `--delete-archives` (the owner's yes). |
| `learn/snapshots/<stamp>/<hex>.json` | Deletes a draft snapshot 14 days after `diff` closed it (`closedAt`: the draft was sent or deleted) |
| `learn/candidates.md` | Deletes each row whose `Last seen` day is older than 30 days (no archive). A table with no `Last seen` column uses `Date`. `expiredRows` counts them. |
| `learn/snapshots/<stamp>/` | Deletes a snapshot folder older than 60 days, also when its drafts are not closed |
| `writes.jsonl` | Keeps only the lines with a time after the cursor (with no cursor, all lines). `expiredRows` counts the others. |

`tidy` writes the archive file first and the active file last: a stop leaves the row in the active file. A row with a date that `tidy` cannot read stays, and `unreadRows` names it. `tidy` prints `deleted` (paths from `.marcel`), `moved`, `unreadRows`, `expiredArchives` and `expiredRows`.

### The tables that the program and the owner both write

`memory/people.md` (who is who, at most 150 people and 24 KB) and `memory/glossary.md` (what the words of the company mean, at most 200 words and 16 KB) are Markdown tables. The owner can change, add or delete a line in them. `check` names each one over its limit in `overLimit` (`unit`: `rows` or `bytes`).

- Whose word it is, is one fact of each cell. The program keeps the text that it wrote last (`people-state.json`, `glossary-state.json` in `.marcel/`). The same text is the program's; another text, also an empty one, is the owner's, and the program never writes over it.
- `Nr` is the number of a row and never changes, so a person stays the same person after a corrected name or address. When the owner writes another person over a line, the old address still leads to that line and the other cells stay: for another person, delete the line and add a new one. On a new line, the owner leaves it empty.
- A row that the owner deleted does not come back, by none of its addresses, until the owner writes it again. When the file is gone or empty, all rows come back, with the owner's words.
- All that is not this table stays letter by letter: words above and below, other tables, an own column of the owner, and each cell that the program does not write.
- The program writes only when it knows the table for sure. Else it changes nothing, and the error (`unsure-table`) names the file, the line and what is wrong with it: a renamed column, two such tables, a line with a cell too few or too many, or a number that is not known.
- After a stop in the middle of a write, the next run still knows which words are the program's.
- When the owner saves the table while the program works, it begins again, 3 times at most, and then leaves the table for this run (`busy`).

What stays open: a save in the moment between the last look at the table and its write (some thousandths of a second) is lost. An editor that holds an old copy and saves it later takes out the newer rows, and this counts as the owner's change. After a stop, a row that the program was just adding or taking out, and that the owner deletes before the next run, can come back one time. After a stop, a cell to which the owner gives back exactly the older text of the program can count as the program's. After a stop, a cell that the program had just emptied can count as emptied by the owner, and then it stays empty. Two computers must not write one workspace at the same time.

A state file that cannot be read stops the step, and nothing is written. `people` writes the first table, `words` the second one.

### Who is who: `people`

```bash
bun run src/main.ts people --workspace <folder>
bun run src/main.ts people --input <file> --workspace <folder>
```

`people` counts the days on which the owner had contact with each person in the last 90 days, from the mail index of the store and, when they are there, from `Calendar/_meta/people.jsonl` and `Chats/_meta/people.jsonl`, and keeps the 150 persons with the most days in `memory/people.md`. Then it looks up the title and the manager of colleagues. It prints counts and no name: `file`, `people`, `added`, `left`, `counted` (`false` when the store has no mail index: then the list stays as it is), `lookedUp`, `noPerson` (rows that left because they are no person) and `stopped` (why the look-ups ended early, else `null`).

- A meeting counts when it began, is not cancelled, has at most 10 people, and the owner invited or accepted. The people in it count as met, so a person of another company comes in. A chat counts on each day that has a message, with at most 10 people. It does not say who wrote, so a person of another company does not come in through a chat alone.
- A mail counts when at most 10 people are in it. Drafts, junk, robots (`no-reply`, newsletters, notices), desks (`support`, `helpdesk`, `reply+<code>`) and a received mail that does not name the owner in To or Cc (a mailing list) do not count. The program knows the addresses of the owner only from the mails that the owner sent and that are in the copy: with no sent mail, nobody is counted, and a mail to another address of the owner does not count.
- A colleague (an address with a domain from which the owner writes) comes in with each contact. A person of another company comes in only when the owner wrote to them.
- `Sure` is `yes` for a name and an address from the mail, `you` for a line in which the owner wrote, and `guess` when the line has a "(guess)", also when the owner wrote another cell of it.
- A person leaves 90 days after the last contact, or when 150 others have more. A line in which the owner wrote never leaves, and it counts in the 150.
- An address stays one person until the owner puts two in one line. Take one of the two out again, and they are two persons: the second one comes back with its next contact. An address that the owner replaces with another one still leads to the same person. But what the program found on the old address (title, manager) goes out, and the new address is looked up.

The look-ups (`ask-marcel-office-read`, read only):

- Only addresses with a domain from which the owner writes. New persons first, then those of 7 days ago or more, a seventh of the list on each day. Never more than 40 on one day. A room or a group that is known costs none.
- One time in 7 days also the owner, their manager and their reports. The manager and the reports are always on the list.
- Without a sign-in, after 3 failures one after the other, or 50 seconds after the start of the run, they stop, and the next run goes on. Each one is counted before it starts, so a run that is stopped does not begin the count again. The list itself is always written.
- An address that Microsoft 365 does not know on two different days leaves the list for 90 days (one time can be a busy moment). It does not leave for that when it wrote a mail that is in the store: so a colleague with an older address stays. A person who left the company, and wrote before, stays until 90 days after the last contact.
- A line is in doubt when Microsoft 365 gives no title, no department and no manager, or does not know the address. It stays, at the end of the list and behind the others when the list is full (the program remembers the doubt for 90 days after it left): it can be a shared mailbox, and it can be a person with an empty profile. The manager and the reports of the owner, and a line in which the owner wrote, are never in doubt.
- Before the persons, the program asks two other questions, with places of their own outside the 40. `list-rooms`, one time a day when a line is new or in doubt, else one time a week: an address on it is a meeting room, also when its own look-up is days away. It is one question for each 100 rooms, at most 20 on one day. `list-groups`, one time a week for each address that Microsoft 365 does not know, or that has no place in the look-ups of today: one that is there is a group. It is one question for each 10 addresses, at most 15 on one day. After the persons it asks for the ones that they did not find. So one day has at most 75 questions. A room and a group leave at once, also when they write mails, and do not come back. When Microsoft 365 refuses a question, the line stays in doubt. No other sign takes a line out: a guest that was invited in the place of a room can be a person.
- A person with no known name has the address as the name, until a mail or Microsoft 365 gives one.
- `.marcel/people-lookups.json` remembers the days of the look-ups, the rooms and the groups. Without it, they begin again.

`people --input <file>` does what a mail shows or the owner said (`{"operations": [...]}`, see the page `references/people.md` of the skill). It prints `file`, `people`, `done` and `refused` (`at` and `why`):

- `fact` (company, role, about) needs a received mail of the store, not in junk, from this address (`from_email`, never the name). A role is always a guess. A company is sure only when the own text of the mail names it and the registered domain is its first word or words. A free domain (gmail) shows nothing.
- `join` needs a mail from an address that the person already has, with the second address in its own text, or the word of the owner. The new address itself is never a proof.
- `split` takes one address out again, and `apart` keeps two persons apart. Both are kept in `.marcel/people-apart.json`, and then only the owner joins them. The facts of the line stay only when none of them came with the address that goes: else the program does not know whose they are, and it takes its own ones out.
- `confirm` is the word of the owner: from then on no mail changes this cell.
- `ignore` is the word of the owner too: "X is not a person". The line leaves and does not come back, as if the owner deleted it. It is refused when the owner wrote in the line: only the owner deletes that one, in the file. It is also refused for one of two addresses of a person: `split` first, or `person: true` for the person with all addresses.
- `sameName` in the answer of `people` gives the numbers of the lines with one name and other addresses.

What stays open: the program trusts the sender address of the mail that Microsoft delivered, and the text above the quoted part. A forwarded text that has no quote mark counts as the own text of the sender.

### The words of the company: `words`

```bash
bun run src/main.ts words --workspace <folder>
```

`words` reads the notes of `Mailbox`, `Chats` and `Calendar` in the store that changed in the last 14 days (the newest 1,500). The files that the sync tool writes for itself (`_index.md`, `_sync-report.md`, `_board.md`, `_meta`, `_archive`, `_inline`) are no notes: they do not count, and `--input` refuses them as the source of a meaning. It prints `file`, `words`, `left`, `notes`, `mayAsk` (`false` when the owner was asked about a word today) and `found`: at most 20 words that are in 3 notes or more and not in `memory/glossary.md`, each with `word`, `notes`, `note` and `meaning` (or `null`).

- It finds a word by its form: 2 to 12 letters in capitals (at most 2 digits), a capital inside a word (`DevOps`), and a name after "project". It leaves out lines in capitals, addresses, links, code, the first lines of a note, and a list of short forms that everybody knows.
- It leaves out the text of programs: blocks of code, pieces such as `NAD+CZ+X` and names of files, four or more lines one under the other with nothing in small letters, the names of the parts of an EDI message, and a note that is mostly such text. A word of the glossary stays while any text has it, also such a text. A line in a script with no small letters (Chinese, Japanese, Arabic) is never such text, and a short form beside it with no space is found. The words with the most different lines come first, so a word in the same line of each automatic mail comes behind the words that persons write.
- `meaning` comes only from words whose first letters are the short form, with a sign that explains it. Fitting words with no sign are no meaning.
  - `TFR = …`, `TFR means …`, `TFR stands for …`: always.
  - Brackets, `Technical File Review (TFR)` or `TFR (Technical File Review)`. With 2 letters the words need capital letters (`Terms of Payment (TP)`), or no small word such as "the" between them; in `QA (quality assurance)` they also fill the brackets. The `&` of `R&D` stands for its small word.
  - A dash, a colon, an arrow, a quote, `is` or `, or TFR` can stand in a normal sentence too. So these count with 3 letters or more, when each word has a capital letter, or when a dash or a colon makes a line of its own (`TFR: technical file review`, or two cells of a table beside each other). With 2 letters they need both, and no small word (`QA: Quality Assurance`).
  - A meaning can still be wrong, for example in "we take all items (AI)": the run judges it before it goes into the glossary.
- The program looks in all the notes, the newest first, and `note` is the one that has the meaning. With no meaning, `note` is the newest note with the word.
- `Last used` is the day of the newest note with the word. A word that no note has for 90 days leaves. A line in which the owner wrote never leaves.

`words --input <file>` does the operations of the page `references/glossary.md` of the skill, and prints `file`, `words`, `done` and `refused`. `meaning` needs a note of the store with the word and the meaning in the same words. `confirm` is the word of the owner. `ignore` keeps a word out. `asked` notes the day of a question in `.marcel/words-asked.json`: the word is not in `found` for 30 days. In a full list, a new word takes the place of the one that nobody used for the longest time.

What stays open: `words` reads each note in full, so quoted text counts too. A meaning that a person writes wrong in a mail goes in as it is, with its source, until a note or the owner says something else.

### New places in Microsoft 365: `new-places`

```bash
bun run src/main.ts new-places [--yes <id>]... [--no <id>]... --workspace <folder> [--store <folder>]
```

ask-marcel-office-sync looks one time a day, after a complete update, for places that the owner can open and that the store does not have. It writes them to `<store>/.new-sources.json` (its `docs/new-sources-file.md`) and copies nothing. An older ask-marcel-office-sync writes no such file: then the command finds nothing.

With no answer, the command prints what the owner did not answer yet. It leaves out what the store has now or waits for (`.chosen-sources.json`), also when the last look is older:

| Field | Value |
|---|---|
| `firstLook` | One time after the first look: how many places are not in the store. None of them is new. |
| `ask` | The new teams, groups, plans and notebooks: `id`, `kind`, `name` and `with` (what comes with it). A plan of a new team is in the entry of the team. Only kinds that the store has already; a team and a group count as one kind. An `id` that ends in `/files` is the site with the files of a team or a group that the store has already: Microsoft can make it days later. |
| `sitesToTell` | The number of new sites with no team that no earlier output counted. Only with sites in the store. |
| `sites` | All new sites with no team and no answer: `id` and `name`. |
| `parts` | What is new inside a place that the store has and that no update copies: a notebook of a site, when the store has notebooks. Said one time. |

A new channel of a team in the store, and a new library of a site in the store, come in by themselves with the next update. They are in `joined` of the file, and the header of the week file names them in one line, in each plan of one day.

`--no <id>` keeps the no of the owner, also for a plan that comes later in the same team. `--yes <id>` starts a `store-setup --background` with the first day of the store, and keeps the yes only when it started. The output is `copying`, `never` and `startedAt` (and `zoneKept` or `zoneChanged`, as in `store-setup`). An id that is not in `ask` or `sites` is refused, and nothing changes. The answers are in `.marcel/new-places.json`, by the kind and the id of Microsoft, so a new name is no new question. When Microsoft makes a team from a group, a no to the group holds for the team, and after a yes the team is a new question. With a yes, the file also keeps the name of the place: `check`, `collect` and the plan say this name when the copy did not come, not the id.

### The context file of a mail thread: `context-file`

```bash
bun run src/main.ts context-file --thread <conversationId> --workspace <folder>
```

`context-file` prints one JSON document: `path`, the absolute path of the context file of the mail thread, and `exists`, `true` only when a file is at that path. The path is `<folder>/.marcel/context/<key>.md`, where `<key>` is the lower-case hex of the UTF-8 bytes of the last 12 characters of the `conversationId` (all of a shorter id). The draft snapshots use the same key. The agent reads and writes the file itself: `context-file` writes nothing and makes no folder, and its log names no id. With no `--thread`, or an empty one, the command line is refused (exit code 2). `tidy` deletes a context file 90 days after its last change.

### The learn loop: `snapshot` and `diff`

```bash
bun run src/main.ts snapshot --collect <file> --input <file> --workspace <folder>
```

At the end of a run, `snapshot` keeps what the run proposed in `.marcel/learn/snapshots/<stamp>/` (`<stamp>` is the start of the collect). `--input` is a JSON file that the skill writes:

```json
{
  "signature": "Owner Name",
  "drafts": [{ "id": "AAMk...", "internetMessageId": "<abc@example.com>", "subject": "Re: Booking", "to": ["a@example.com"], "cc": [], "text": "Hello Alex,\nThe booking works again.\nThanks" }],
  "moves": [{ "key": "<def@example.com>", "subject": "Invoice 88", "folder": "Finance" }]
}
```

`signature` is the first line of the owner's signature. The `text` of a draft has no context box and no signature. Each draft goes to `<hex>.json`, where `<hex>` is the hex of the last 12 characters of its id (Windows file names ignore the case). `snapshot` refuses two drafts that give one file name, and an input with a missing field. A second snapshot in the same run replaces the first.

```bash
bun run src/main.ts diff --collect <file> --workspace <folder> [--store <folder>]
```

At the start of a run, after `collect` and before any draft is touched, `diff` compares each open draft of the snapshots before this run with the store now, and writes plain facts to `.marcel/runs/<stamp>/learn-facts.jsonl`:

| Fact | When |
|:---|:---|
| `draft-changed` | The draft is still unsent and the owner changed its text. |
| `draft-sent` | The draft is now a sent mail, with changes. |
| `draft-sent-as-drafted` | The draft is now a sent mail, with no change: the form was right. |
| `draft-deleted` | The draft is in Deleted Items, or in a folder inside it: no answer wanted. The field `folder_role` of the message index tells it, in each language of the mailbox. A store of `ask-marcel-office-sync` 0.3.0 or older has no such field: then only the folder name "Deleted Items" counts. |
| `draft-missing` | The store does not have the draft: the owner deleted it for good, or the store has a gap. The run looks for it before it closes an item. |
| `no-sure-match` | Two drafts have the same subject and the same recipients, and neither is in the store by its key. |
| `draft-recipients` | The owner added a person to To or Cc (`added`), removed one (`removed`), or moved one between them (`moved`). It comes beside the fact of the text. |
| `move-changed` | A proposed move whose message is now in a different folder (`proposed`, `now`). |

A draft fact gives `removed` and `added`: the lines of the body (trimmed, no empty line) up to the signature, plain or bold. The signature is the last line that starts with the owner's name, above a quoted mail and below the last line that the draft has too: so a line of the text that starts with the name hides nothing. `diff` compares the words: bold, italic, the marks of a list, a heading, an empty head of a table, spaces, and a link that shows its own address are no change (`src/domain/mail-words.ts`, `src/domain/mail-marks.ts`). `draft-recipients` names each person as the store does: `address`, `name` (absent when the store has none), and `field`, or `from` and `to` for a move. It needs `cc` and `cc_emails` in the message index, a draft that is found by its key, and mail addresses on both sides; without them there is no fact. The store has no Bcc. `diff` finds a draft by its `internetMessageId`. With no key in the store, it takes a sent mail with the same subject after the snapshot, and when two drafts have that subject, the same recipients. `diff` marks a sent or deleted draft with `closedAt`, in each snapshot that has a copy of it, and a later run gives no fact for it. A missing draft of an older snapshot gets `missingAt` in place of it: the fact does not come again, and `diff` still follows the draft. It follows a draft of an older snapshot until it is sent or deleted (60 days, the life of a snapshot): the newest copy of a draft counts, and while the draft is unsent, only the last snapshot gives `draft-changed` and `draft-recipients`. The moves come from the last snapshot. With no key, an older draft matches only a mail to the same recipients of the first 7 days after its snapshot. It prints `snapshot` (`null` when no earlier run kept one), `facts` and `factsFile`, and `notCompared` (`id`, `subject`, `why`) when there is a draft that it can say nothing about: `pruned` (missing, and from before the size limit of the store), `unread` (an older draft whose store note cannot be read) or `no-mail` (the store has no mail; the draft stays open). It refuses a last snapshot whose `meta.json` gives no time (exit code 1), and passes over an older one.

### The first sync of the store

```bash
bun run src/main.ts store-setup --since <YYYY-MM-DD|all> | --days <n> | --since-days <n> <ask-marcel-office-sync source flags> [--background] --workspace <folder> [--store <folder>]
```

`--days <n>` in place of `--since` starts the store n days before today, a first day that stays. `--since-days <n>` (0 to 36500) gives ask-marcel-office-sync a window that moves: each later update reaches n days back from its own day. Give one of the three. ask-marcel-office-sync keeps one window for all the sources of the store, the chats too. The small first sync (mailbox, calendar, To Do and all chats, 14 days): `store-setup --days 14 --mailbox --calendar --todo-lists all --chats all --workspace <folder>`. Add Teams, sites and OneDrive after the first good run.

`store-setup` starts the first ask-marcel-office-sync sync: `ask-marcel-office-sync --out <store> --keep-runs 30 --since <day> --yes <source flags>` (or `--since-days <n>`), with a time limit of 4 hours. The skill asks the owner the sources and the first day at the first start. Only ask-marcel-office-sync source flags pass: `--mailbox`, `--calendar`, `--people`, `--onedrive`, `--team <name>`, `--todo-list <name>`, `--notebook <name>`, `--site-url <url>`, `--site-id <id>`, `--lists <site>`, `--group-id <id>`, `--plan <title>`, `--chat <name>`, and `--sites`, `--loop`, `--teams`, `--groups`, `--todo-lists`, `--notebooks`, `--plans`, `--chats` with `all`. `store-setup` prints `ok` (ask-marcel-office-sync ended with 0 or 3), `startedAt`, `seconds`, `since` (or `sinceDays`), `sources` and `lastLine` (the last line of ask-marcel-office-sync, or its reason when it refused the command line), and `notCopied` when a source is not there yet. The exit code is 0 when `ok` is `true`, else 1.

A flag that names one source can come more than one time: `--team North --team South`. The first run takes all the flags that have no name, and each name has a run of its own after it, also when there is only one: ask-marcel-office-sync takes one name of a kind in a run, and it stops at a wrong name, which so holds nothing else. A site of its own run gives all its libraries, which needs ask-marcel-office-sync 0.4.0. The time limit is for all the runs together. `ok` is `true` when each run ended with 0 or 3, and `lastLine` and `exitCode` are of the first run that failed. When another sync takes the store between two runs, the set-up ends there, and the next `collect` asks for the sources that are left.

With a size limit, `store-setup` keeps its window inside it: a first day before the limit day (or `all`) becomes the limit day, and `--since-days` over the limit becomes the limit. The next prune would delete what an older window gets.

One store sync at a time. Each `store-setup` writes the record `.marcel/store-sync.json`: `pid`, `startedAt`, `window`, `sources`, `background`, `earlier` (the first day of the earlier window and the source folders of the store at the start, or `null` for a store with no source; after set-ups that failed also `came`, the sources that they brought, each with the start of its set-up, and `copies`, the times in which they wrote) and `end` (`endedAt`, `ok`, `exitCode`, `lastLine`, or `null` while the sync runs; with `hasCopied: true` when the set-up failed only for sources that it asked for by their name: then its first day and all the rest count as copied). A sync runs while it has no end, its process is there, and it started less than 4 hours and 10 minutes ago. The lock of the store counts too (`<store>/.sync.lock`, with the process id of each ask-marcel-office-sync): a sync that goes on after its `store-setup` was stopped, or one that somebody started by hand, runs while its process is there. The lock also says when its process started. When the process with that id started later, it is another program (the computer was restarted), and the lock holds nothing. With any doubt, it holds. While a sync runs, `store-setup` is refused: "a store sync runs since <time> (process <pid>): wait for its end (check gives storeSync), then run store-setup again" (exit code 1). A record that cannot be read is no sync: it is logged, and a new sync replaces it.

`--background` starts the sync in a new process of ask-marcel (`store-setup ... --sync-child <start time>`, with no window) and returns at once. It prints `background: true`, `pid`, `startedAt`, `since` (or `sinceDays`), `sources` and `marker` (the path of the record), with exit code 0. That process runs ask-marcel-office-sync with the limit of 4 hours, then writes the end into the record. A process that does not start ends the sync as failed, and `store-setup` stops at `startSync`. A process that is gone with no end (a crash, a restart of the computer) is a failed sync, and a new sync can start.

`check` prints the record as `storeSync`, or `null`: `status` (`running`, `done` or `failed`), `running`, `background`, `startedAt`, `sources`, `endedAt`, `exitCode` and `lastLine` (for a sync with no end that does not run, why: its process is gone, or it passed its limit of 4 hours). For a sync that only the lock names, `startedAt` is the time of the lock, and `sources` is empty when the record is of another sync. When ask-marcel-office-sync ends with 4 (another one took the store at the same moment), `collect` gives the row `busy`, and `store-setup` puts the record of before back.

**A first copy that is not complete.** Microsoft can refuse one source of the set-up, for example because it is busy. The set-up goes on with the other ones, and each `collect` asks again for what is missing. ask-marcel-office-sync keeps the list of it in `<store>/.chosen-sources.json` (its `docs/chosen-sources-file.md`), and ask-marcel only reads it. `store-setup` and `check` print `notCopied`, only when a source is missing: `source` (with the channel or the library in brackets) and `reason`, in plain words. A source that Microsoft refused on three days is not in it: nobody waits for it any more. `check` is not ready while the mail is missing. A store with no source but with such a list is set up: `collect` goes on with it, and a second set-up is not necessary. `changes` and `diff` take a store whose mail is missing as one with no mail.

A version of ask-marcel-office-sync before this list stopped at the first refusal and forgot the rest. So after an update that is done, `collect` compares the store with the record of the set-up, and gives ask-marcel-office-sync one time the sources that have no folder. When a later set-up replaced the record, the sources of the first start count too (`--mailbox --calendar --todo-lists all --chats all`).

A source that comes later than the others is treated as in the first plan: what changed from two days before the day of the set-up on is news, and the older items are only counted, in `extensionBaseline` and in one line of the digest with a number for each source. An item is counted only when three things prove that it is older: the folder of its source (for a team the channel, for a site the library) was not in the store at the look before, the change files of ask-marcel-office-sync give its row as `added` with a time before that day, and its note gives no later time. A new mail has its own time. An item that nothing proves is shown, with `maybeOlder` in `changes.jsonl` and "can be older" in the digest. That is so for each card of a plan that comes late, because Microsoft gives no change time for a card (its day of creation or completion can prove that it is new). The same mark is on each earlier item when no file tells the day of the first question: an older version kept only its last set-up. A change in a source that was in the store is plain news, also when another source of the same kind is missing or refused. `.marcel/late-sources.json` keeps the folders that were there and the time at which each new one came: `collect` looks before its update and `changes` after it, and a second `store-setup` changes nothing in that. A folder that cannot be listed leaves the file as it is.

`check` gives `copyFrom`, the first day that the copy holds (`2026-11-16`, or `all`). A set-up with older days that did not end well does not change it. It is absent when the day is not known.

`.marcel/first-copy.json` keeps the source flags of a set-up that the sync tool perhaps did not take (`waiting`), each with the time of the first set-up that asked for it (`since`): another sync held the store, the program did not start, or a crash stopped it. `why` has the last line of a sync that failed at such a source, and `notCopied` gives it in plain words: for a name that the sync tool did not find, it says so at once, also before the next `collect`. `notCopied` names them, and the next `collect` asks for them. A flag leaves the file when a sync that named it is done, or when the list of the sync tool names its source. A source with a name of its own (`--team <name>`) is asked for one time more only. When the store was held, the last line of `store-setup` says that Ask Marcel tries again by itself. It says "run store-setup again" when the store starts later than the day asked for, or when no run can update it yet. The people directory (`--people`) is no part of a first copy: nobody waits for it. A source with a name of its own (`--team Operations`) has a run of its own there, because the sync tool stops at a name that it does not find. It is asked for one time more. When the sync tool does not find it then, the collect has a row for it ("the first copy of Operations", `failed`, with the last line of the sync tool), and the plan shows this row in `Sources`, with the reason in plain words: "Ask Marcel did not find it. Look at the name, then ask for it again." When a set-up stopped before it had one source, `notCopied` says that it must start again, because no update goes on with it.

`check` gives `setUpAgain` for a set-up that asked for older days than the store has and did not begin, for example because another sync held the store: `since` (or `sinceDays`), `startedAt` and `sources`. Each `collect` asks for the sources again, but never for other days, so the skill offers this set-up to the owner. It waits in `.marcel/set-up-again.json` until the skill deleted this file after the answer, or until the store has its days. A set-up that began is no such case: ask-marcel-office-sync keeps the new first day before it copies something, also with no sign-in.

An older ask-marcel-office-sync (before 0.4.0) could leave out a place that Microsoft refused, and told nobody. When Microsoft gave a list of every site, Loop workspace, SharePoint list, notebook or plan in part, it took that list as whole. A set-up that stopped at a refused source did not take what came after it. So for a copy of an older version, `.marcel/old-lists.json` keeps the kinds that can lack a place: a kind with a folder in the copy that the last set-up asked for with `all`, and a kind with places from before that set-up, because nothing says how those were chosen. For Teams and group inboxes that the last set-up asked for with `all`, only a set-up that ended badly counts. Chats and To Do lists are not in it: each update takes all of them, if the owner chose that. The digest and the plan ("Can be missing in your copy") then ask the owner one time, in one question for all kinds: why, one `store-setup` command that reads the lists again from the first day of the copy, and that it takes every place of these kinds, also a whole place that the owner deleted from the copy. A part that he deleted inside a place, for example one channel of a team, does not come back. When somebody changes something in that part at Microsoft later, the next normal update copies what changed again. No run starts it without a yes. The question stays until a run that asked is closed, and comes again after a scheduled run that the owner did not continue. `nothingNew` is false until then. The question waits while the ask-marcel-office-sync in use is older than 0.4.0 or its version is not known, because that one can leave a place out again. A kind leaves the file when a `store-setup` with it is done by 0.4.0 or later. A copy that starts with 0.4.0 gets no question, and a copy with no record of a set-up gets none either. The question leaves out a kind that a set-up reads just now, and comes back when that set-up stopped. Limit: when somebody ran ask-marcel-office-sync 0.4.0 by hand, with flags of sources, in an older copy with one set-up, before the first `collect` of this version, the copy looks like a new one and no question comes. Then run the command yourself, with the kinds of your copy and its first day (`copyFrom` in `check`): `ask-marcel store-setup --workspace <folder> --since <first day> --sites all --loop all --lists all --notebooks all --plans all --teams all --groups all --background`. It takes every place of these kinds.

Each plan names the missing sources in its header, one line for each reason ("Not in your copy yet: Calendar, Chats."), until they are there. `changes` gives them in `notCopied`, and in the digest, with the ones that came since the last plan. `nothingNew` is false when the last plan does not say what is missing now. A source that Microsoft refused on three days (a To Do or a calendar that is switched off for the account) is in one plan only, as "No access", and the run goes on without it. The refused chats and channels stay in the list of `no-access.json`. With no calendar in the store, the plan says so in the day and in the week, and never that there is no meeting. When the list of the sync tool is damaged, the plan says that it cannot tell what is missing. With a damaged list, or with no list, it calls no source there. `.marcel/first-copy-told.json` keeps what the plans said. A row of the problem file about such a source counts neither as a failed source nor as a refused file.

| Exit code | Meaning |
|:---|:---|
| 0 | Done. For `check`: ready. For `collect`: each source is done. For `changes`: also when nothing is new (`nothingNew: true`). |
| 1 | Stopped: the plugins folder cannot be read. For `collect`: the store was not updated. For `changes`: the collect file, the message index or the state file cannot be read, the store cannot be listed, or a file of the run cannot be written. For `done`: the collect is refused, or a file cannot be written. |
| 2 | Bad command line |
| 3 | `check`: the workspace is not ready. `collect`: the store was updated, and one or more plugins failed, or a store sync runs (`storeBusy: true`). |

### The size limit of the store: `store-prune`

```bash
bun run src/main.ts store-prune --days <n> [--keep-folder <name>]... [--apply] | --off --workspace <folder> [--store <folder>]
```

ask-marcel-office-sync deletes nothing by itself, so a store that gets a sync each hour grows. `store-prune` sets a limit:

| Form | What it does |
|:---|:---|
| `--days <n>` (1 to 36500) | A dry run: it writes the keep list and runs `ask-marcel-office-sync prune --older-than <n> --dry-run` (with the keep folders, the keep list and `--keep-runs 30`). It keeps no setting. |
| `--days <n> --apply` | The first prune, then it keeps `.marcel/store-prune.json` (`days`, `keepFolders`). From then, each `collect` prunes after a store update that is done. |
| `--off` | It removes the setting. No prune runs. |

A unit of the store is pruned when it stopped being live more than `<n>` days ago (the rule of ask-marcel-office-sync). The limit covers each source that ask-marcel-office-sync prunes: mail threads, events, tasks, threads of a group inbox, posts of a channel, days of a chat, OneNote pages, files of a library, `_archive/` days and `Picked/` items. ask-marcel gives no `--prune-skip`. These units stay:

- each mail thread with a mail in a folder of `--keep-folder` (the skill gives the folders with the roles "own action" and "waiting for others"),
- each mail thread that has a context file (`.marcel/context/`): `.marcel/prune-keep.txt` names them, from `Mailbox/_meta/threads.jsonl`, before each prune,
- each mail thread with an open flag or an unsent draft, and each open task (ask-marcel-office-sync),
- each file of a library that a unit that stays links (a mail thread, a thread of a group inbox, a day of a chat): ask-marcel-office-sync names it `linked from <note>`,
- each note with own words: one that somebody changed goes to `_archive/kept/`, and one of which no record says whether somebody wrote in it stays in its place. The lines of `summary` count both.

`Picked/` is pruned by age, as the rest. ask-marcel-office-sync keeps no number of days, so no other sync (a store sync in the background, an ask-marcel-office-sync by hand) prunes with no keep list. A line of the thread index that cannot be read stops the keep list, and no prune runs.

It prints one JSON document: `mode`, `days`, `keepFolders`, `keptThreads` (the threads of the keep list), `summary` (the lines of ask-marcel-office-sync for each source and the total, as ask-marcel-office-sync writes them) and `setting` (the limit after the command, or `null`). It refuses while a store sync runs, and on a store with no source. A prune that fails keeps no setting (exit code 1).

### The items and the plan file: `items` and `plan`

```bash
bun run src/main.ts items [--input <file>] --workspace <folder> [--store <folder>]
bun run src/main.ts plan --collect <file> --text <file> --workspace <folder> [--store <folder>]
```

The plan is a view of the data. Each count, table, time and link of the plan comes from a file. The agent writes only the free text.

`items` keeps the open work of the owner in `.marcel/items.json`: each item has a number (`id`), a `kind` (`action`, `decision`, `task` or `waiting`), a `state` (`open`, `done`, `no-answer` or `dropped`), a `title`, a `due` day, a `deadline` day, a `who`, `keys` (`thread`, `message`, `draft`, `task`, `event`, `chat`, `chatMessage`, `recording`) and `links` (`draft`, `context`). The numbers never change. With `--input`, it applies the operations file of the agent, `{ "operations": [...] }`:

| `op` | Fields | What it does |
|:---|:---|:---|
| `add` | `kind`, `title`, and optional `due`, `deadline`, `who`, `keys`, `links`, `why`, `id` | A new item with the next number. An open or `no-answer` item of the same kind with one same key (not `chat` or `recording`) gets the change instead (`updated`, or `reopened` for a `no-answer` item). An `add` of a `task` with the `task` key of an open `waiting` item makes no second item: `already-waiting`, with the `id` of that item. Its title and its date stay. It takes the `deadline` when it has none or a later one. `laterDeadline` names one that is later and was not taken. `deadlineWas`, also for `updated` and `reopened`, is the deadline that the change replaced. `taskDue` is there when the date of the task is earlier than the date of the item, or when the item has none. |
| `update` | `id`, and the fields to change: `kind`, `title`, `due`, `deadline`, `who`, `keys`, `links`, `why` | It changes the item. With another `kind`, the number, the start and the other fields stay. That is refused for a closed item, and when an open or `no-answer` item of that kind has the same key (not `chat` or `recording`). |
| `close` | `id`, `state` (`done`, `no-answer` or `dropped`), `by` for `done` (`mail`, `chat` or `other`), an optional `sent` for `mail`, and `why` (optional, but needed for `chat` and `other`) | It closes the item. A deleted draft gives `no-answer`, and a newer mail in the thread opens the item again. |

A close with `by: "mail"` says that the owner replied by mail, and the store must prove it: `Mailbox/_meta/messages.jsonl` must have a message with the direction `sent`, after the ask, in the thread of the item. A draft is no proof. The thread comes from the `message` key, or from the `thread` key through `Mailbox/_meta/threads.jsonl`. The ask is the mail of the `message` key, else the newest mail that the thread received before the item, else the start of the item. `sent` names a sent mail of a different thread (its `internet_message_id`). With no proof, or with an index that cannot be read, the file is refused.

One bad operation refuses the whole file, and the item file does not change (exit code 1). An operation with a field that is not in this table is a bad one too, and the message names the field. Two starts at the same moment lose no change: one works at a time (`.marcel/items.lock`), and the next one waits up to twenty seconds, then it names the process that works and changes nothing (exit code 1). It prints `file`, `changes` (`op`, `id`, `result`: `created`, `updated`, `reopened` or `closed`) and `open`. With no `--input`, it prints `file` and the open `items`, by number.

`plan` writes the week file `<folder>/ask-marcel-plan-<Monday>.md` again from the data:

- the header: the first run of the week (`Made`), this run (`Updated`), the time zone and where it came from, the sources of `collect`, the files with no access (from `runs/<stamp>/no-access.json`: `No access: <n> files (<new> new), <w> chats or channels, <u> lines not read`, each part after the files only when it is not 0, and `; the list can miss files: no run for more than 30 days` with a gap) and the version,
- the days before today, as the file holds them,
- today: the summary of the agent, the meetings of `Calendar/_agenda.jsonl` (not cancelled and not declined) and the blocks of the agent that begin today, by time, and the actions due today or before, with their links,
- the tables of the items: the tasks of the next days, the decisions and the items that wait on others,
- the text of the agent (need to know, learned, FYI, and its sections), the meetings and the blocks of the rest of the week, each with its day, and `Your notes`.

A calendar draft of the run (the subject starts with `[DRAFT] `) shows with the type `Draft`, not `Meeting`: no invitation went out. Its subject stays as it is. Two rows of the agenda with the same start, end and subject (after a trim) show as one row: two copies of one invitation. A block of `rows` can name its calendar draft (`eventId`, the `event_id` of the agenda): with the same start and end, the plan shows only the block, except when `meetingNotes` has a note for the draft. Without that id both stay, also with one name: a draft that the plan hides is work that nobody sees. When an `ops.json` of the run moves a calendar draft (`update-calendar-draft` with another `start`), its row says so, because the plan is written before the batch: `this run asks to change its time, see the list of changes`. It gives no hour: the new time is on the clock of the mailbox, whose zone the program does not know. An event with the `sensitivity` `private`, `personal` or `confidential` shows as any other: its subject, and the note of the agent.

The store keeps each time in UTC, and the plan shows each time one time, in one zone. The zone comes from the `Time zone:` line of `.marcel/memory/profile.md` when it holds an IANA name (for example `Europe/Paris`), else from the `timezone` of the store (`.sync-settings.json`), else from this computer. A tool of the package that starts in the work folder gets the zone of the profile or of the store too (`ASKMARCEL_TZ`, for `today`), if no zone was given. A profile line that is not an IANA name never gives the zone: the header quotes it.

`store-setup` and `collect` give the zone of the profile to `ask-marcel-office-sync` (`--timezone`), which files each item under a day of it and keeps it for the store. Of a zone with an old and a present name, the name that this system knows goes: `Asia/Kolkata` on Windows and Linux, `Asia/Calcutta` on a Mac. With no zone name in the line, they give no zone. A store that does not name its zone (`timezone` in its settings) gets no other zone before one update in its old zone, and `zoneKept` in the output says so one time (`.marcel/zone-kept.json` holds what the output said). When a store gets another zone, `zoneChanged` says one time that notes that are there already can keep the day of the old zone: `ask-marcel-office-sync` 0.4.0 or newer keeps each chat message in one current note, to the east and to the west. Update Ask Marcel on every computer that uses the folder before you change the time zone: an older version on the same folder can still lose chat messages after a move to the west. The output of a run can get lost, so `plan` tells the owner: both lines wait in `.marcel/zone-news.json`, and stand in the header of the plan ("Time zone of your copy") until a run that updated the store wrote its plan and closed with `done`. The plan gives `zoneChanged` only when the store has the new zone. The plan of a scheduled run counts only after the owner continued that run.

`--text <file>` is the JSON of the agent: `summary`, `needToKnow`, `doneSinceLastPlan`, `learned`, `fyi` (lists of texts), `rows` (`start`, `end`, `type`, `text`, with times in UTC or with an offset), `meetingNotes` (a text for each event id), `sections` (`title`, `body`), `noAccessNew`, `cleanUp` and `firstPage`. A missing field is empty. One field of the wrong form refuses the file, and no file changes.

`cleanUp` is the mail clean-up as threads, by the `note` of each thread: `moves` (`thread`, `folder`, `rule`, `summary`: the moves out of the Inbox), `stay` (`reason`, `threads`: the threads that stay) and `otherMoves` (the fields of `moves`, and `from`: the moves out of the other folders. A `from` that is the Inbox refuses the text file). The agent gives no count and no message id. `plan` finds the messages of each move in the message index of the store, and writes `runs/<stamp>/moves.json`: for each move `thread`, `subject`, `from`, `to`, `rule`, `summary`, `last` (the time of the newest message of the thread, in any folder) and `messages` (`id`, the Graph id, and `key`, the `internet_message_id`). With no move, the list is empty. The counts of the plan come from the threads.

`plan` refuses the text file (no file changes) when a block of `rows` begins before today or after Sunday, in the time zone of the owner (the message names each one). It also refuses it when an Inbox thread of `inbox.json` is in no group, when a thread is in two groups or is not in `inbox.json`, when a move has no message in its source folder or a message with no id, when a group that stays has no reason or the reason "no move rule", or when a target is not a folder of `folder-rules.md` with a role other than `inbox`. With no `cleanUp`, or with no Inbox list to check it, `plan` writes the plan and says so. The plan file has a `Mail clean-up:` header line and, with a clean-up, a `Mail clean-up (proposed hh:mm)` table.

A long plan starts with a first page of at most 700 words, for today. The full plan stands under it, below `# Annex`, and loses nothing. The page comes when the plan has more than 700 words (the days before today and `Your notes` do not count, and of a link only its name counts). It goes when the plan has 500 words or less, so that the form does not change each day. The title of such a file is `# Plan, <Weekday> <YYYY-MM-DD>`, and `plan` prints `firstPage`: `chosen` or `by date`.

The page has the sign-in request and the sources that were not updated, then `Now`, `Decide`, `Meetings` (today), `Notes to self` and `Team`. Each item has one row at most, and the program writes the count of all open items that have none. `firstPage` of the text file chooses the rows: `now`, `decide` and `notes` (lists of `id`, and an optional `text`; in `decide` also `advice`) and `team` (`who`, an optional `chat`, `ids`, an optional `text`; one row for each chat). At most 7 rows in `now` and `team`, 10 in `decide` and 5 in `notes`; at most 25 words for each row, and 35 in `decide`. With no `firstPage`, the program chooses: the deadlines first, then by date. When the plan is short, it does not use the field.

An open item whose `deadline` is today or the next working day (`src/domain/deadline.ts`: on a Friday that is Monday) must have a row. `plan` refuses a `firstPage` without it, names each such item, and says how many of them have room. It asks only for what fits: it first makes the smallest page with these rows, and counts them. When not all have room, or a day full of meetings leaves none, a line on top of the page gives the others by number. An item with no `deadline`, as each one of an older version, goes by its `due` day.

`plan` refuses the text file (no file changes) when a row of `firstPage` names no item, when an item has two rows, when a decision is not in `decide` or another item is there, when a row of `decide` has no `advice`, when a chat has two rows, when a list, a row or the page is too long, when a decision that is due is not in `decide` and `decide` has room, or when an action or a task of today has no row and `now` has room. The message names each problem with its number. An entry of `sections` can name its `plugin`: the page then has one line for all of them, with their titles and a link to the annex (at most 5 titles of 8 words). The row of an item that closed is left out. When `<folder>/teams-texts-<today>.md` is there, `Team` links it.

`plan` finds `Your notes` also when the owner changed the heading: another case or level, spaces or a colon. `Notes` and `My notes` count at level 1 or 2 when the full name is not there. When the old week file has a section that the new one does not have, `plan` prints its title in `leftOut`. When the plugins took 5 minutes or more, the header and `slowPlugins` say how long, and name the slowest one ("The plugins took 17 minutes. The slowest: sales-report, 14 minutes.").

Before it changes a file, `plan` keeps a copy of it in `runs/<stamp>/plan-before.md`. The first run of a new week takes `Your notes` from the file of the week before, and adds one `Next week:` line to that file. It prints `file`, `zone`, `zoneSource`, `before`, `previous`, `open`, `agendaRows`, `agendaBadLines`, `cleanUp` (`ok`, `missing`, `not checked: <why>` or `none: the copy has no mail`, then with the number of the mail moves of the text file, which are left out) and `inboxThreads` (the count of `inbox.json`, or null).

The header of the plan has a `Sign-in` line from the field `signIn` of the collect summary: `Sign-in: ends <day> <time> at the latest; a run in its last 2 hours renews it`, `Sign-in: good, end not known`, or `Sign-in: not checked in this run`. When only the owner can sign in (Microsoft can ask for the password or the second factor), the first line under the title is `Ask Marcel needs you to sign in.` With no browser for the sign-in, it says so, with the command that installs one. This line takes no other line away. A collect with no such field gives no line.

The header of the plan also has a `Plugins` line from the receipt of the last close (`.marcel/plugins-applied.json`; `plan` runs before `done`): `Plugins (last close <day> <time>): 3 applied · 2 not due · 1 failed`, `closed with no receipt (<reason>)`, `Plugins: no receipt yet`, or `Plugins: none` for an owner with no plugin. Each plugin that failed at the last close, and a close with no receipt, gets one bullet at the top of "Need to know".

### A backup of the workspace: `backup` and `backup restore`

```bash
bun run src/main.ts backup [--to <folder>] [--cloud-ok] --workspace <folder>
bun run src/main.ts backup restore <zip> [--apply] [--cloud-ok] --workspace <folder>
```

- **What goes in** is a fixed list (`src/domain/backup-list.ts`): `items.json`, `memory/*.md` with its archive months, `plugins/*.md`, `plugins-off/*.md`, the newest week plan, and four files of the program: `people-state.json` and `glossary-state.json` (each only with its table: which texts are the program's, and which rows the owner took out), `people-apart.json`, and `new-places.json` (the owner's answers on new places). So the zip also holds older texts of these tables, and the addresses of people and the words that the owner deleted. `backup.json` comes first in the zip, with the version, the time, and the size and SHA-256 of each file. A link is never followed. `leftOut` names each other file of these folders: a line that looks like a key (`key`, with `line`), a link, no text, another kind of file, a name that is the same on Windows, a record with no table (`no-table`), one that cannot be read (`damaged`), or one that changed at each of three looks (`changed`).
- **The file.** `<workspace>/backups/ask-marcel-backup-<day>-<time>.zip`, or `--to` a folder that is there. The zip is written as `.part`, read again and compared by its bytes, then renamed. It never takes the place of another file. Over 50 MB it stops and names the largest files. It lists the folders before and after the reads. When a file that is there is missing in a list, because a program is saving it, it looks again, and stops after three looks (`busy`).
- **A cloud folder** (`src/domain/cloud-folder.ts` knows the usual names) gets nothing without `--cloud-ok`: exit code 3 and `ask: "cloud"`. A folder that it does not know can be a cloud too.
- **`backup restore`** with no `--apply` changes nothing and shows `backup`, `now`, `memoryOnlyHere`, `pluginsToApprove`, `pluginsReplaced` (the plugin files that are here with another text, on or off) and `rowsOfOwner` (the tables of the zip with no good record: each text in them counts as the owner's from then on). A zip that this program did not write byte by byte in this form is refused as a whole: other names, a changed byte, links, or more bytes than it says.
- **`--apply`** makes a backup of the present data, writes all new files beside the old ones, then changes them by renames. The old files stay in `.marcel/archive/restore-<time>/old/`. `state.json`, `runs/`, `collect-last.json`, `open-plan.json`, `pending-run.json` and, with a memory in the zip, `people-state.json` and `glossary-state.json` move there too, and the records of the zip take their place: the next run is a first run. `new-places.json` keeps the present answers beside the ones of the zip, and the present one wins. A plugin that comes back loses its yes in `plugins-approved.json`.
- **A stop in the middle.** `.marcel/restore-pending.json` is there from before the first rename until after the last one. The next command of the workspace that finds it puts the old files back. A restore does not start while a plan is open or a write works.

### The write batch of a run: `write plan`

```bash
bun run src/main.ts write plan --collect <file> --workspace <folder>
```

`write plan` puts the writes of a run in one batch, so that the owner can read them and say one yes. It starts `ask-marcel-office-write` with `--dry-run` only: it changes nothing in Microsoft 365. The skill text uses the batch for each task, calendar draft and mail move (`references/writes.md`), and `scripts/write-guide.test.ts` checks that text against the code.

It reads `runs/<stamp>/moves.json` of `plan` (it stops when there is none), and each `runs/<stamp>/writes/<group>/ops.json` of the drafters:

```json
{ "todo": [{ "why": "...", "op": { "op": "add", "list": "Tasks", "title": "...", "due": "2026-12-18" } }],
  "planner": [{ "why": "...", "command": "create-planner-task", "options": { "plan": "...", "bucket": "...", "title": "..." } }],
  "calendar": [{ "why": "...", "command": "create-calendar-draft", "options": { "subject": "...", "start": "...", "end": "..." } }] }
```

Each `op` has the form of `apply-todo-ops`, and each name in `options` is an option of the command, with no `--` and with a text as its value. A batch can hold the To Do ops `add`, `update` and `move`, the commands `create-planner-task`, `update-planner-task`, `update-planner-task-details`, `create-calendar-draft` and `update-calendar-draft`, and the moves of `moves.json`. All else refuses the file, and nothing starts: a delete or a remove, a notice to other persons (`notify-others`), `unassign`, a series, an unknown field, and an entry with no `why`.

One task, one calendar draft or one mail thread is one line of the batch, in this order. Each line gets one dry run. A line is `planned`, with its state before the write, or `refused`, with its reason: an error of the command, a message that is not in its folder now, or a move to Deleted Items, Junk Email or Outbox. A refused line does not stop the others (exit code 3). With no sign-in, or with no answer of the tool, the run stops and there is no batch (exit code 1).

`write plan` writes the batch in `.marcel/writes/<id>.json` (`<id>` is the time in UTC, or the next free second when there is a batch with this name, with the start and the end of the collect, and for a move the time `last` of `moves.json`) and the tables for the owner in `runs/<stamp>/write-batch.md`. It prints `batch` (the id), `file`, `table`, `planned` (a count) and `refused` (`n`, `title`, `reason`). With nothing to write, the first three are null.

### The writes of a batch: `write apply`

```bash
bun run src/main.ts write apply --batch <id> [--without <numbers>] --workspace <folder> [--store <folder>]
```

`write apply` writes a batch of `write plan` after the yes of the owner. `--without 3,7` takes lines out: they become `left-out`, and a later start does not write them. A number that the batch does not have, or a line that is written or possibly written, refuses the command, and nothing starts. An id that is not the time form of `write plan` is refused (exit code 2).

Before the first write, it refuses (exit code 1, nothing written):

- a batch that is not there, that `write plan` did not write in this form, or with a run folder out of the workspace. An agent can edit the file, so each line passes the checks of `write plan` again, and the command of a line comes from its kind, never from the file;
- a batch older than 30 days (the undo of the write tool keeps 30 days);
- a batch while another `write apply` or `write undo --apply` works in this workspace, on this batch or on another one, which can have the same line. The lock file `.marcel/writes.lock` is made only when it is not there, so of two starts at the same moment one writes. The answer names the batch and the process that works. When that process is gone, the next start on the same computer takes the lock over at once. On another computer, or in a new container, nobody can ask for that process, so this start is refused until the last save is 15 minutes old. After that, a line that is done stays done, and a line that was in the middle becomes `unknown` and is not written again. After a kill at the moment at which a lock is made or taken over, the next start can need ten minutes. A batch file that names a process which saved it less than 15 minutes ago is refused too, as before;
- a command of the batch that is off in `ask-marcel-office-write config --list`. The answer names each command with its lines. The program never turns a command on: the owner does it, or takes the lines out with `--without`.

A line that a different batch of the same run did, or possibly did, becomes `refused`, and the reason names that batch.

Then it writes the open lines (`planned`, `failed` and `stayed`) in their order: the tasks, the calendar drafts, then the moves. For each line:

1. A move first reads the mails that came since the start of the collect, one time for the run, in all the folders (`ask-marcel-office-read list-mail-messages`, at most 1,000). A mail of the thread that is not a draft, that is newer than `last` and that the store does not have keeps the thread in its folder: the line is `stayed`. With more than 1,000 mails, no list, or a thread with no conversation id in the store, each move stays, and the tasks and the drafts go on.
2. One dry run. When its answer is not the one of `write plan` (an error, or a state before the write that changed), the line is `stayed`, and its write does not start.
3. The batch file gets the state `started`, then the real write starts (limit 10 minutes).
4. The answer gives the state of the line: `done` (each change made), `partial` (some items failed or were passed over), `stayed` (no change), `failed` (Microsoft 365 refused the write before a change: access, not found, a bad request, too many requests, or the dates of a To Do task did not come in the time zone of the mailbox) or `unknown` (a network error, the time limit, an error that the program does not know, or an answer that it cannot read: the write possibly changed the item). A write that the journal of the tool could not record is `done` with the reason `no undo`.
5. The write log gets the lines of the write, then the batch file gets the state of the line, its `runId`, `writtenAt` and the ids before and after each change.

A stop leaves each written line in the file. No sign-in, a command that is off, a dry run with no answer, a program that does not start, or a batch file that cannot be saved stops the run (exit code 1): the answer says how many lines are done, and the same command goes on with the lines that are still open. A line that has the state `started` at the next start becomes `unknown`: look at the item. A write log that cannot be written stops nothing: the batch file says which lines are not logged, and the next start adds them one time.

It prints `batch`, `file`, `counts` (the number of lines in each state), `runs` (`n`, `title`, `runId` of each write: `write undo` puts a run back), `notDone` (`n`, `title`, `state`, `reason`, `runId` of each line that is not done or left out) and `notLogged`. Exit code 0 when each line is done or left out, else 3.

### The undo of a batch: `write undo`

```bash
bun run src/main.ts write undo --batch <id> [--lines <numbers>] --workspace <folder>
bun run src/main.ts write undo --batch <id> --apply --lines <numbers> | --all --workspace <folder>
```

`write undo` puts back the lines of a batch: for each line with a run id (`done`, `partial`, `undo-partial` or `undoing`), the last line first, it starts `ask-marcel-office-write undo <runId>`. With no `--apply` it shows what the undo of each line puts back, and changes no file. With `--apply` it does the undo, and it needs `--lines`, or `--all` for the whole batch: a `--lines` that was lost must not undo everything. `--lines 3,7` takes only these lines: a number that the batch does not have refuses the command (exit code 1). It refuses the batches that `write apply` refuses (not there, not of this form, older than 30 days, or while another process writes in this workspace, with the same lock; the undo with no `--apply` needs no lock), and a wrong id or a wrong list gives exit code 2. A switch of `config` never refuses an undo.

The write tool checks each change before it puts it back, and passes over an item that changed after the write (`changed`) or that is gone (`missing`). Thus the undo of a line can start again. With `--apply`, for each line:

1. The batch file gets the state `undoing`, then the undo starts (limit 10 minutes).
2. The answer gives the state of the line: `undone` (each change is back: a moved mail with a new id, a new task or calendar draft deleted, a changed one with its fields of before), or `undo-partial` (an item did not come back: the reason names each one, and the next start tries it again). A run that the write tool had put back before is `undone`. A run that is too old or not in its journal keeps its state, with the reason. An undo that the journal of the tool could not record is `undone`, with that reason.
3. The write log gets a line for each item that came back, then the batch file gets the state of the line and the result of its undo (`undo`: `at`, `reason`, and for each change `after`, `status` and the new ids `now`).

A line with no run id has no undo: a line `unknown` or `started` (the write possibly changed the item), and a line `done` or `partial` with `no undo`. No program starts for it, and the answer names it with its ids: look at the item. A line that was not written keeps its state. A line that `write undo` touched is not written again by `write apply`.

No sign-in, a program that does not start, or a batch file that cannot be saved stops the run (exit code 1): the lines that are undone stay undone, and the same command goes on. An undo with no answer (the time limit, an error that the program does not know) keeps the line `undoing`: the next start does its undo again, and an item that is not where the write put it gets the reason `possibly put back at the stop: look at the item`.

It prints `batch`, `file`, `applied`, `lines` (for each line with a run id: `n`, `title`, `kind`, `state`, `reason`, `runId`, `complete` and the `items` of the answer), `noUndo` (`n`, `title`, `kind`, `state`, `reason`, `before`, `changes` of each line with no undo) and `notLogged`. Exit code 0 when each line is back (or will be back, with no `--apply`) and no line is in `noUndo`, else 3.

## Plugins

A plugin is one markdown file in `.marcel/plugins/`, and its file name is its name. Add the file to add a source. Remove the file to remove the source. A new file, or a change of the file or of a file that its command names, waits for `plugins approve <name>`: only then a command reads or starts the plugin. `.marcel/plugins-approved.json` keeps the yes, with the hash of each file. A plugin that starts the program of Ask Marcel stays on after an update of it: the file at that path is then the program that runs now, and the owner installed it. `plan` names each plugin that waits. `plugins --refuse <name> --shown <fingerprint>` keeps the owner's no in the same file, in the list `refused`, for exactly these files: the plugin is off, in `refused` of `plugins` (`name`, `kind`, `at`), and no command and no plan asks about it until one of the files changes. It takes an earlier yes away, and a later `plugins approve` takes the no away. An older version of the program does not know the list: it asks again, and starts nothing. The program is found by its path, with the usual extensions (`tools/sync` for `tools/sync.ts`), as a module of `python -m`, inside a quoted command, or as the `package.json` of a named folder. The files that a script imports, and a program that is only on the PATH, are not in it: with no program file found, the answer has a `warning`. The main skill does not change. A source plugin has three parts:

| Part | What it does | Who uses it | Where it is in the file |
|:---|:---|:---|:---|
| Collect | Gets the new data of the source | `collect` (kind `script`), or the main run (kind `agent`) | `run` and `output`, or `## Collect` |
| Read | Tells the triage how to read that data | The triage | `## Read` and `## Rules` |
| Research | Gives the researcher read-only commands | The researcher | `## Research` |

The complete guide is [`references/plugins.md`](../../skills/ask-marcel/references/plugins.md) of the skill. `scripts/plugin-guide.test.ts` runs each sample of the guide through the parser, and checks that each parser reason in the problem table is the text of the parser.

`transcripts.md`:

```markdown
---
kind: agent        # agent: the agent obeys the rules. script: collect starts a command. tool: research only. rule: rules for steps of the run.
---
## Collect
- Always download each new transcript to the output folder.
## Read
- Always read all new transcripts in full before the plan.
```

The front matter is the block between the two `---` lines, one `key: value` on each line. Text after ` #` is a note. `kind` is `script`, `agent`, `tool` or `rule`. A `script` plugin also needs `run`, the command that `collect` starts (for example `run: bun tools/tickets.ts --since 2d`). Its `output` (optional) is the folder that the script writes, from the workspace folder or as a full path: `changes` reads it for news. A `tool` plugin is for research only: `collect` does not start it, and it needs a `## Research` section. Its `command` (optional) names the program that the section calls, so that `check` can find it on the PATH. A tool with no `command` is an MCP connector. `keep_days` (a whole number of 1 or more) is the number of days that `tidy` keeps the data of the plugin; another value is left out, so the data stays. The text after the block is the rules.

Any plugin can have a `## Research` section: the commands or the MCP tools that an agent can call for research, their limits (read-only, time window) and one example. The section ends at the next `## ` heading. A `script` or `agent` plugin with this section is a daily source and a research tool. The ask-marcel-office-sync store and `ask-marcel-office-read` are always available for research and need no plugin file.

## Package

```bash
bun run scripts/build-package.ts
```

The build makes one zip for each platform, each with its checksum file, in `dist/` (git-ignored). `--platform <name>` makes one zip, for a local test. A release build makes the four zips from the same commit and the same code.

| File | Content |
|:---|:---|
| `ask-marcel-<platform>.zip` | One folder `ask-marcel/`: the skill text of `skills/ask-marcel/` (`SKILL.md`, `INSTRUCTIONS.md`, `INSTALL.md`, `get-tools.ps1`, `get-tools.sh`, `references/`, `agents/`), `CHANGELOG.md`, `VERSION.json`, `LICENSE`, `THIRD-PARTY-NOTICES.txt`, and `bin/` with the program and `node_modules/` (Playwright, for the sign-in; no exe or dll in it) |
| `ask-marcel-<platform>.zip.sha256` | The SHA-256 of the zip. It is a separate file because the zip holds the skill text: the checksum of the zip cannot be inside it. |

| Platform | Bun target | Program | `tested` in `VERSION.json` of a release |
|:---|:---|:---|:---|
| `win-x64` | `bun-windows-x64` | `bin/ask-marcel.exe` | `published only after the smoke test on Windows x64 in this release run` |
| `linux-x64` | `bun-linux-x64` | `bin/ask-marcel` | `published only after the smoke test on Linux x64 in this release run` |
| `macos-arm64` | `bun-darwin-arm64` | `bin/ask-marcel` | `published only after the smoke test on macOS arm64 in this release run` |

The fourth zip, `ask-marcel-bun.zip` (`--platform bun`), is for people who have Bun. It is one for the three systems, because nothing in it is compiled: `bin/program/` has one readable file for Ask Marcel and for each tool, made by the same bundler with the same patches (`scripts/package/bun-zip.ts`). `bin/ask-marcel` starts it on Linux and Mac, and on Windows an agent starts Bun with `bin/ask-marcel.js`. Both give Bun two settings files of ours as options, since Bun else runs code that a settings file of the start folder names. The start file refuses to go on without them. In `VERSION.json`, `platform` is `bun`, `exe` is `null`, `start` names the start file, and `needsBun` is the version of the build, the oldest one that starts it. `scripts/smoke-bun.ts` tests it on each system, and `scripts/smoke-forms.ts` the change from one form to the other on Linux. `scripts/smoke-mail.ts` sends invented mails through each zip on each system.

The zip holds `VERSION.json`, so `tested` cannot change after the test: it names the rule of the release, and `run` gives the address of the release run. In a zip of another build, `tested` is `not by the build`, and there is no `run`.

The build writes each zip itself (`scripts/package/zip.ts`): each entry is marked as made on Unix with its mode, 0755 for the program and 0644 for each other file, so that an unzip on Linux and Mac gives a program that starts. The first build of a new target downloads the Bun runtime of that target one time, into the Bun cache.

The zip has no plugin, no memory and no personal data. The version of the package is the `version` of `package.json`; `metadata.version` of `SKILL.md` must be the same. `VERSION.json` names the version, its public name (`release`), the platform, the program (`exe`), how the zip was tested (`tested`), the signer, the tools inside the program (`inside`), the version and the commit of each tool, and the version of the two office packages that ask-marcel-office-sync holds.

Only the Windows program can have a signature, and it has none until the certificate is there: then `signer` in `VERSION.json` is `null`. The Linux and Mac programs have none. For the Mac program, the build reads its code signature block and prints what it found (`scripts/package/mac-signature.ts`): if it is ad-hoc, and if the hash of each page matches the program. That shows that the block fits the program, not that macOS starts it: only a start on a Mac shows that. A Developer ID and notarization are not part of the build.

`ask-marcel.exe` (`ask-marcel` on Linux and Mac) is the only program. The program finds its folder, its tools and `VERSION.json` with either name. It holds the Bun runtime one time, and ask-marcel-office-sync and the three office tools as modules (`scripts/package/one-exe.ts`). A tool runs as `ask-marcel.exe tool <name> <arguments>`, with the same output, help text and exit code as the separate tool. The tools are in the `INSIDE` table of `scripts/build-package.ts`, one line each. Inside the exe, `collect` and `store-setup` start `ask-marcel.exe tool ask-marcel-office-sync`, read, write and ask-marcel-office-sync start their token helper as `ask-marcel.exe tool ask-marcel-office-auth token`, and the conversion child of ask-marcel-office-sync is `ask-marcel.exe --sync-convert-child`. ask-marcel-office-sync converts the bodies of mails in a second program, which it can stop: `ask-marcel.exe --sync-body-child`. The entry names these words in `globalThis.askMarcelSyncBodyChild`, and the build stops when the sync tool does not read them, or does not know `--time-limit` (`scripts/package/sync-tool.ts`). auth records the exe in the shared locator file `~/.ask-marcel/token-helper.json` as its own token helper, so other programs that sign in start `ask-marcel.exe token ...`: the exe answers it as `tool ask-marcel-office-auth token`.

The build signs the exe when `ASK_MARCEL_SIGN_THUMBPRINT` names a code-signing certificate of the Windows store (`Cert:\CurrentUser\My`). It uses `signtool sign /fd SHA256 /tr <url> /td SHA256` when it finds `signtool.exe` (`SIGNTOOL`, the PATH or the Windows SDK), else PowerShell `Set-AuthenticodeSignature` with the same certificate. The time-stamp server is `ASK_MARCEL_TIMESTAMP_URL` (no default); Certum documents `http://time.certum.pl` (its `https` address does not answer). The certificate is in the store only while the owner is connected in SimplySign Desktop: when it is not there, the build stops with `connect SimplySign Desktop, then run the build again`. The build never asks for a token and never writes the thumbprint into a file. Then it checks each signature (`signtool verify /pa /all` and a Valid status with that thumbprint), starts the exe, and writes the signer (`subjectSha256`, `issuer`, `thumbprint`) and the signing time into `VERSION.json`, with no name of a person. With no certificate the build stops: `--unsigned` makes a local test package, which is not for a release. Tests and local builds do not sign: the certificate has a monthly limit of signatures.

`LICENSE` is the license of Ask Marcel. `THIRD-PARTY-NOTICES.txt` has the license text of each library in the program, and of Bun with the libraries inside Bun. The build makes it for each zip from the report of the bundler, which names each file that it packed (`scripts/package/notices.ts`). The texts come from the packages. `notice-pins.json` gives the address and the SHA-256 of each text that no package has: the texts of Bun, of a library that publishes none, and of code that an author bundled or copied by hand. So a build needs the network. The build stops when a text is missing, a license is not on the list in `notices.ts`, a download is not the pinned text, a pin is for another version of Bun or of the library, a library holds a bundled file that no list knows, or a file of a library has a copyright line whose holder no text of this library names. For the last case there are two ways out, both in `notice-pins.json`: `inside` for the text of another library, or `spellings` for a holder that the texts name in another spelling, for one library and with a reason. A new version of Bun needs a look at its `LICENSE.md`, then new pins. Playwright has its own license files in `bin/node_modules`, and no zip leaves the build without them.

The tools come from the local repositories `ask-marcel-office-sync` and `ask-marcel-office-cli` next to this repository (or the folders that `OFFICE_SYNC_REPO` and `OFFICE_CLI_REPO` name). The build reads them and never changes them. It patches six texts in the bundle (one of them in two files) and stops when a text is not there exactly once (see `scripts/package/patches.ts`). The program reads no settings file of Bun (`bunfig.toml`, `.env`) from the folder where it starts (`scripts/package/compile.ts`), and finds Playwright, and each package that Playwright asks for, only beside itself (`scripts/package/playwright-folder.ts`). The build stops when a new Playwright asks for a package that this file does not name. ask-marcel-office-sync holds its own copies of the office packages read and write. A release run stops when a copy is not the package of the office pin (its version, changelog, command list, readme or usage guide differs), and another build prints a warning (`scripts/package/office-pair.ts`). The build refuses a tree of this repository with changes that no commit holds, a tool repository with changes to its tracked files, a personal name (the identity check of the whole repository), a `SKILL.md` whose `name` is not its folder name or whose `description` is not 1 to 1,024 characters, a file of a workspace or a plugin file in the zip, and a `.sh` file of the zip with a CR byte (a Windows line end, also mixed line ends or a lone CR): bash on Linux and Mac does not run it. The message names each file. It also refuses a library with no license text or with a license that is not on its list (see below). The build changes no file. `--dirty` builds uncommitted work for a test: the commit of `ask-marcel` in `VERSION.json` then ends with `-dirty`.

```bash
bun run scripts/smoke-package.ts
```

The smoke test tests the two installs, with a PATH that has only the Windows folders and a new home folder. It calls no Microsoft 365 service.

| Install | What the smoke test does |
|:---|:---|
| By copy (the zip dropped into an agent) | It unzips the zip into a temporary skills folder, checks that `ask-marcel/` holds `SKILL.md`, `INSTRUCTIONS.md`, `INSTALL.md`, `VERSION.json`, `get-tools.ps1` and `bin/ask-marcel.exe` as the only exe, and the two license files. It runs `ask-marcel.exe --version`, `paths`, `check` on an empty workspace, `--version` and `--help` of the tools, `tool ask-marcel-office-read` and `tool ask-marcel-office-sync` with no sign-in (`not_authenticated`: the token helper ran through the same exe), `ask-marcel.exe token` with no sign-in, the ask-marcel-office-sync conversion of an HTML file and a PDF file, and a tool name that is not inside. |
| By `npx skills` (the text with no `bin/`) | It runs `get-tools.ps1` with the built zip as a local source, then `ask-marcel.exe paths` from the per-user folder: it must name its four tools inside itself. |

On Linux, the smoke test of the Linux zip runs in WSL Ubuntu with `python3` only (no `unzip`, no Bun). It gives each file the mode that the zip holds, as `unzip` does, and checks that `bin/ask-marcel` is a program and that the two license files are there. Then it runs the same steps as on Windows, `store-setup --background`, and `get-tools.sh` with the zip as a local source:

```bash
wsl -d Ubuntu -- python3 -I scripts/smoke-linux.py /mnt/c/<path>/dist/ask-marcel-linux-x64.zip
```

It does not test the sign-in (no browser in WSL) or a sync with Microsoft 365. Nothing on this computer tests the Mac zip.

`scripts/smoke-mail.ts` is the test of a mail, for the zip of the system and the zip for Bun. The script is Microsoft 365 itself, with two invented mails, a certificate that `openssl` makes for this run, and an invented token. A first copy and a small update go through the packed program, and the text of each mail must be in the copy. It also stops a run in the middle of a mail: the program for the bodies must end too. The jobs `test-windows`, `test-linux` and `test-macos` of a release run it:

```bash
bun --no-install scripts/smoke-mail.ts dist/ask-marcel-linux-x64.zip dist/ask-marcel-bun.zip
```

`get-tools.sh` (in the skill text) is the script for Linux and Mac. It reads the zip of the platform (`--platform`, by default this machine) from a local folder (`--source`), compares the SHA-256, checks the version, copies `bin/` and `VERSION.json` to `~/.local/share/ask-marcel/<version>`, marks `bin/ask-marcel` as a program, and on a Mac removes the quarantine mark of that folder. These zips have no signature that a shell can check, so it downloads nothing from a release, also in a dry run (`--dry-run`). It unzips with `unzip`, or with `python3` when `unzip` is not there.

`get-tools.ps1` (in the skill text) gets the exe for a skill folder with no `bin/`. It reads the version from `metadata.version` of `SKILL.md`, gets the zip and its `.sha256` file from the release `v<version>` of `ask-marcel/ask-marcel`, compares the SHA-256, checks the signature of the exe against the signer that the script itself pins (the SHA-256 of the subject of the certificate, and the issuer; it reads no signer from the zip, and no message names the signer), and copies `bin/` and `VERSION.json` to `%LOCALAPPDATA%\ask-marcel\<version>`. It asks nothing; `-DryRun` prints what it will do; `-Source` takes a local folder. While no signer is pinned (before the certificate), it refuses every download from a release, also in a dry run, and a local folder still works with no signature check.

### The release workflow

A pushed tag `v<version>` starts `.github/workflows/release.yml`. Its jobs, in order:

| Job | What it does |
|:---|:---|
| `tag` | `scripts/check-release-tag.sh`: the tag is `v` + the version of `package.json`, `CHANGELOG.md` has a section for that version, and the commit is on `main`. It reads the pins. |
| `gates` | `ci.yml` itself, called as a shared workflow: the same list as for each push. |
| `build` | Checks out ask-marcel-office-sync and ask-marcel-office-cli at the commits of `release-pins.json`, installs the locked packages with no install script, and runs `build-package.ts --for-signing`: the Linux and Mac zips, the zip for Bun, and the Windows package with a program that has no signature. |
| `sign` | Waits for the approval of the environment `release`. It installs SimplySign Desktop (version and SHA-256 in `release-pins.json`), signs in (`scripts/simplysign/login.ps1`), signs the one program (`scripts/sign-exe.ts`, with `scripts/package/sign.ts`) and always signs out. It installs no package, builds nothing, and starts no program of the build. |
| `package` | `scripts/package-windows.ts`: the Windows zip. It refuses a signed program that is not the program of the build plus a signature (`scripts/package/signed-copy.ts`). Then the release notes, from the section of the version in `CHANGELOG.md`. |
| `test-windows`, `test-linux`, `test-macos` | The smoke test of each zip on its own system. On Windows also: a valid signature with a time stamp. |
| `publish` | A draft release with the four zips (Windows, Linux, Mac, and the one for Bun) and their `.sha256` files, then the public release. Only this job can write to the repository. A run that fails before that leaves no public release. |

Each job compares the SHA-256 of the files that it gets with the value that the job before it recorded. `scripts/release-workflow.test.ts` holds the rules of the workflow. The secrets of the environment `release` are `SIMPLYSIGN_USER` and `SIMPLYSIGN_OTPAUTH` (the full otpauth text: it names its own algorithm), and its variable is `ASK_MARCEL_SIGN_THUMBPRINT`. Only the login step gets the secrets. No script prints the subject of the certificate, because it can hold the name of a person: anyone can read it in the signature of the program.

A run by hand (Actions, release, "Run workflow") is a rehearsal: the gates, the build, a Windows zip with no signature, and the smoke test of each zip. It skips `sign` and `publish`, so it reaches no environment, no secret and no write access, and makes no release.

The login of the job `sign` has a rehearsal of its own, with no secret: `.github/workflows/signing-rehearsal.yml`. On the same Windows runner it installs the pinned SimplySign Desktop, opens its login window with the functions of `login.ps1` (`scripts/simplysign/window.ps1`), types an invented text into the two fields, reads the first field back before and after the second one (so TAB went to the second field), and clears both. It never presses Enter, so it sends no login. It starts by hand, and on a pull request that changes `scripts/simplysign/`, the SimplySign pin of `release-pins.json` or the workflow. It does not show that Certum accepts a real login: only a run with the secrets shows that.

The entry of `.claude-plugin/marketplace.json` has no `version` until the first release. An app gives a new copy of the skill only when the version changes, and with no `version` the commit is the version, so each change of `main` arrives. Before the first release tag, the owner sets the variable `ASK_MARCEL_SIGN_THUMBPRINT` of the environment `release` in the settings of the repository (the name before the rename, with `AUTO_CHEF`, does nothing). At the first release, add `"version"` with the version of `package.json`, in the pull request that makes that release, and raise it in each later one. `scripts/marketplace.test.ts` compares the two when the field is there.

To move ask-marcel-office-sync, ask-marcel-office-cli, Bun or SimplySign Desktop, change `release-pins.json`.

The office pin goes up first. Then ask-marcel-office-sync takes the packages of that office tag and gets its own tag, and its pin goes up: a release run refuses any other pair.

To raise the pin of a tool:

1. In the repository of the tool, release the version first: its tag `v<version>` comes before the change of this repository that needs it. Do this for ask-marcel-office-cli and for ask-marcel-office-sync separately.
2. Open one draft pull request for one tool. A pull request that is not a draft lands by itself when its checks are green, before the build of step 4. Set the `commit` of the tool in `release-pins.json` to the full commit of that tag. The pins of today are the tags `v0.8.1` of ask-marcel-office-sync and `v3.3.1` of ask-marcel-office-cli.
3. Put in the same pull request the changes of the skill text and the code that this version of the tool needs, so that no commit of `main` has a pin and a skill that do not agree.
4. While the pull request is a draft, run the build with the tool repository at that tag (for a local test package, from a committed tree: `OFFICE_SYNC_REPO=<path of the ask-marcel-office-sync clone> OFFICE_CLI_REPO=<path of the ask-marcel-office-cli clone> bun run scripts/build-package.ts --unsigned`; without `--unsigned` and with no `ASK_MARCEL_SIGN_THUMBPRINT` the build stops, and without `OFFICE_SYNC_REPO` it looks for a folder `ask-marcel-office-sync` next to this repository), the smoke test (`bun run scripts/smoke-package.ts`) and the Verify commands below. Then run the release workflow by hand (a rehearsal) on the branch.
5. When all of step 4 passes, ask the owner. On the owner's yes, mark the pull request ready: that is the merge, because it lands by itself when its checks are green.

The pin of the signer in `get-tools.ps1` (`$SignerSubjectSha256` and `$SignerIssuer`) comes from the certificate itself. With its public `.cer` file, in PowerShell:

```powershell
$c = New-Object Security.Cryptography.X509Certificates.X509Certificate2 'C:\path\certificate.cer'
[BitConverter]::ToString([Security.Cryptography.SHA256]::Create().ComputeHash($c.SubjectName.RawData)) -replace '-', ''
$c.Issuer
```

```bash
ask-marcel.exe --version
ask-marcel.exe paths
```

`--version` prints the version of the package. `paths` prints one JSON document: `version`, `ownerNow` (the `day`, `weekday` and `time` of the owner now, with the `zone` and its `zoneSource`: `profile` or `store` of the workspace, `computer`, or `given` with `--tz <zone>`), `weekdays` (the weekday of each day from a week before that day to two weeks after it), `tools` (each tool with its absolute `path`, its `place`, its `version` and its `command`, the array that starts it) and `missing`. The agents start `ask-marcel-office-read` and `ask-marcel-office-write` with these commands, so that they do not depend on the PATH. `check`, `collect` and `store-setup` start a tool inside `ask-marcel.exe` first, then an exe of the tool in its folder, then the tool on the PATH (a separate program there). Under `bun run src/main.ts` there is no package folder, so the tools come from the PATH.

## Layout

| Path | Content |
|:---|:---|
| `src/` | The command line of the skill (Clean Architecture: `domain`, `use-cases`, `infra`, `presenter`, `composition`) |
| `scripts/` | The gate scripts of the atelier standard, the build and smoke scripts of the package (`smoke-linux.py` for the Linux zip), and the tests of `get-tools.ps1` and `get-tools.sh` |
| `../../skills/ask-marcel/` | The skill text: `SKILL.md` (the entry), `INSTRUCTIONS.md`, `INSTALL.md`, `get-tools.ps1`, `get-tools.sh`, `references/` and `agents/`. No code. |
| `../../catalog/` | The plugins that we offer to everybody, and `index.json`, the list of them. `scripts/build-catalog.ts` checks them and writes the list. The list is inside the program: `plugins --catalog` reads it |
| `CHANGELOG.md` | The changes of each version of the package |

A run keeps its personal data in the workspace folder `.marcel/` (plugin files, memory files, state, runs). This folder is never in the repository.

## Verify

The commit hook and CI also run `bun run scripts/check-skill-words.ts` on `skills/ask-marcel/`: `INSTRUCTIONS.md` has at most 4,000 words, `SKILL.md` and `INSTALL.md` at most 500 each, and each file of `references/` at most 2,000. A new rule replaces an old one. `bun test` also runs `scripts/get-tools.test.ts`, the tests of the download script (Windows only; the Linux runner of CI skips them).


```bash
bun run test
bun run lint
bun run typecheck
```
