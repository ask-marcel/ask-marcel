# The commands in full

Read this file before the first command of a run. `INSTRUCTIONS.md` ("Paths and commands") has all the commands and says how to start them. These are the ones with more flags, fields or exit codes than its table shows.

| Command | What it does |
|:---|:---|
| `plugins` | Lists the plugins: `plugins`, `invalid`, `waiting` (no yes yet), `research` (with a `## Research` section) and `rules` (`steps`, `rules`, `map`). |
| `check [--store <folder>]` | Tells if the workspace is ready: tools, memory files, plugin files, research tools, and the store (`storeSetUp`, `storeSync`, `store`). Exit 3 = not ready. Also prints `overLimit`, `staleFollowUps` and `noProof` (`references/receipt.md`). These do not change `ready`. |
| `store-setup --days <n> \| --since <YYYY-MM-DD\|all> <ask-marcel-office-sync source flags>` | Starts an `ask-marcel-office-sync` sync, with a time limit of 4 hours. `--background` returns at once (`references/store-setup.md`). Prints `ok`, `since`, `sources`, `lastLine`. Exit 1 = failed. |
| `store-prune --days <n> --keep-folder <folder> [--apply] \| --off` | A size limit for the store: a dry run, or a prune with `--apply` (`references/store-setup.md`, section 5). |
| `collect` | `ask-marcel-office-sync update`, then each `script` plugin, one after the other, each with a time limit (15 min, or `timeout_minutes` of the plugin). Exit 3 = a plugin failed, or a store sync runs (`storeBusy: true`, `ok: false`). |
| `changes --collect <collect-file>` | The change gate. It reads the store and the `output` folder of each script plugin. It gives each change after the cursor, with no cap. Writes `<run>/changes.jsonl` and `<run>/digest.md`, and prints `baseline`, `nothingNew`, `since`, `news`, `owner`, `ownWrites`, `extensionBaseline`, `noAccess`, `noAccessWhole`, `noAccessUnread`, `noAccessGap`, `noAccessFile`, `pruned`, `inboxFile`, `inboxThreads`, `pluginsChanged`, `alwaysDue`. |
| `tidy [--delete-archives]` | Moves the old rows of `decisions.md`, `follow-ups.md` and `key-dates.md` to `memory/archive/<YYYY-MM>/`, and deletes expired data (`references/memory.md`, section 1). Prints `deleted`, `moved`, `unreadRows`, `expiredArchives`, `expiredRows`. |
| `items [--input <file>]` | The open work of the owner in `.marcel/items.json`, with numbers that never change. `--input` applies an operations file: one bad operation refuses the file (exit 1). Prints `changes` and `open`, or with no `--input`, the open `items` (`references/plan-commands.md`). |
| `people [--input <json>]` | Counts the owner's contacts of the last 90 days into `memory/people.md`, and looks up some titles. With `--input`: facts and answers about persons (`references/people.md`). Exit 1: write its message in "Need to know", and go on. |
| `plan --collect <collect-file> --text <file>` | Writes the week file again from the items, the agenda of the store, the collect and the text file. Keeps the old file in `<run>/plan-before.md`. Prints `file`, `zone`, `zoneSource`, `open`, `agendaRows`, `agendaBadLines`. |
| `done --collect <collect-file> [--plugins <file>]` | Moves the cursor to the end of the collect, and keeps the message snapshot for the next `changes`. Exit 1 = refused (a collect with `ok: false`, older than the cursor, or a wrong plugin receipt: `references/receipt.md`): the cursor stays. A busy collect gives `moved: false`. |
| `snapshot --collect <collect-file> --input <file>` | Saves the drafts and the moves that the run proposed, from an input file, in `learn/snapshots/<stamp>/` (`references/learn-loop.md`, section 3). |
| `diff --collect <collect-file>` | Compares each open draft with the store now, and writes plain facts to `<run>/learn-facts.jsonl` (`references/learn-loop.md`, section 4). |
