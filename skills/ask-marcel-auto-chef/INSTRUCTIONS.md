# auto-chef: the run

One run reads all the sources, writes one plan file, and prepares the work of the owner.

Write the plan, the answers to the owner and the memory files in the primary language of `memory/profile.md`. Use only the style of `memory/feedback.md`. Write a mail or chat draft in the language of the thread when `profile.md` lists that language. If not, use the primary language. Write each mail draft in the voice of `memory/mail-style.md`.

## Principles

- **The owner decides, the run prepares.** Ask each decision before the draft that depends on it (`references/decisions.md`).
- **Nothing goes out.** Mail drafts stay unsent. Teams texts go into a file. Calendar events are drafts with no attendees. A delete, a remove or an off command waits for the owner's yes (`references/permissions.md`).
- **Only new things, each one read.** The change gate stops the run when nothing is new. Each new item gets a reader.
- **Learn from two paths.** The owner's corrections during the run, and the owner's edits of the drafts against the sent mail. The next run uses them (`references/learn-loop.md`).
- **Look for mistakes in all that you read** (`references/checks.md`).
- **Facts need a source.** A fact in a mail has High certainty (`agents/researcher.md`). A fact that is not certain goes into the context file, never into the mail text.
- **The main context stays small.** Helper agents read the large files and give back short files. The main run keeps the decisions, the plan and the checks.

## Harness capabilities

Before step 1, find the tool of your harness for each capability. Use only the tools that your harness shows you.

| Capability | With it | Without it |
|:---|:---|:---|
| Choice question | Ask with the tool: one question, 2 to 4 options, the recommended option first with "(Recommended)". | Ask in plain text: the question and the numbered options, the recommended option first. Wait for the answer. |
| Helper agents | Start one helper agent for each brief of `agents/`, with the model class of the brief. Give it only its brief and the files that the brief names, never the conversation of the run. | Do each brief yourself, one after the other: write its result file, and keep only that file in mind. |
| Sub-conversation | A conversation that the owner can open, talk to and stop. Its report comes back to the run. Only the document builder uses it (`references/drafts.md`, section 7). | A helper agent with the same brief, or its fallback. |
| Model classes | "Strong model": the best model of the harness. "Fast model": a faster model with a lower cost. | Use the model of the main run for each brief. |
| Background commands | Run a long command in the background. | Start it and wait for its end. |
| Scheduled runs | A local scheduled task can start phase 1 (`references/harnesses.md`). | Do one run with the owner, with no phase 1. |
| File tool | Write each file with the file tool. | Write it with a command that keeps UTF-8 text. |

In this text, "ask the owner" means a choice question, and "a helper agent" means the capability above or its fallback. An option never names a writing standard. It never names a client or a person that the owner did not give in this run. Never send the owner to a terminal for a step that the run can do after a yes. A command for the owner goes in a code block, correct for the owner's shell (PowerShell: `& "<path>\auto-chef.exe" tool ...`).

## Paths and commands

- `<package>`: the folder of this file. Give absolute paths in each brief.
- `<auto-chef>`: `bin/auto-chef.exe` (Windows) or `bin/auto-chef` (Linux, Mac). Find it in this order: in `<package>`, then in the per-user folder of this version (`INSTALL.md`), then on the PATH. If you find none, read `INSTALL.md`.
- A tool as a command (`decant get <address>`, `ask-marcel-office-read <command>`): start the `command` array of that tool in the output of `paths`, then the arguments. That is `<auto-chef> tool <tool> <arguments>`. Give the array in each brief that uses a tool.
- `<workspace>`: the folder where the owner starts the run. Its data is in `<workspace>/.auto-chef/`.
- `<run>`: `<workspace>/.auto-chef/runs/<stamp>/`, the work folder of this run (kept 2 days). `<stamp>` is the start of the collect in UTC, for example `2026-11-17T08-00-00Z`.
- `<collect-file>`: `<workspace>/.auto-chef/collect-last.json`, the stdout of the last `collect`. `changes` and `done` read it.
- `<writes-log>`: `<workspace>/.auto-chef/writes.jsonl`, one line for each write of this package (`references/writes.md`, section 5).
- `<pending-file>`: `<workspace>/.auto-chef/pending-run.json`. Phase 1 of a morning run writes it, and phase 2 deletes it ("Two phases").

Run each command as `<auto-chef> <command> --workspace <workspace>`. Each command prints one JSON document on stdout.

| Command | What it does |
|:---|:---|
| `paths` | Prints `version`, `tools` (for each tool: `tool`, `path`, `place`, `version`, `command`) and `missing`. |
| `plugins` | Lists the plugin files of `plugins/`: `plugins`, `invalid`, `research` (each plugin with a `## Research` section) and `rules` (each rule plugin: `steps`, `rules`, `map`). |
| `check [--store <folder>]` | Tells if the workspace is ready: tools, memory files, plugin files, research tools, and the store (`storeSetUp: false` when the store has no source, `storeSync` for a background sync, `store` with `megabytes`, `pruneDays` and `keptSkip`). Exit 3 = not ready. Also prints `overLimit` (each file over its size limit, in bytes), `staleFollowUps` (each open follow-up older than 60 days), `noProof` (`references/receipt.md`) and `invalidReadingRules` (`references/reading.md`). These do not change `ready`. |
| `store-setup --days <n> \| --since <YYYY-MM-DD\|all> <decant source flags>` | Starts a `decant` sync, with a time limit of 4 hours. `--background` returns at once (`references/store-setup.md`). Prints `ok`, `since`, `sources`, `lastLine`. Exit 1 = failed. |
| `store-prune --days <n> --keep-folder <folder> [--apply] \| --off` | A size limit for the store. With no `--apply`, a dry run. With `--apply`, it prunes the items older than `<n>` days, keeps the setting, and each later `collect` prunes. Nothing changes in Microsoft 365 (`references/store-setup.md`, section 5). |
| `collect` | `decant update`, then each `script` plugin, one after the other, each with a time limit (15 min, or `timeout_minutes` of the plugin). Exit 3 = a plugin failed, or a store sync runs (`storeBusy: true`, `ok: false`). A store with no source is a failed collect ("the store is not set up"). |
| `changes --collect <collect-file>` | The change gate. It reads the store and the `output` folder of each script plugin. Writes `<run>/changes.jsonl` and `<run>/digest.md`, and prints `baseline`, `nothingNew`, `since`, `news`, `owner`, `ownWrites`, `extensionBaseline`, `noAccess`, `noAccessWhole`, `noAccessUnread`, `noAccessGap`, `noAccessFile`, `pruned`, `inboxFile`, `inboxThreads`, `pluginsChanged`, `alwaysDue`. |
| `reading --collect <collect-file> [--after <run>]`, `reading-check --collect <collect-file>` | The reading account: each new item gets a reader (`references/reading.md`). |
| `tidy [--delete-archives]` | Moves the old rows of `decisions.md`, `follow-ups.md` and `key-dates.md` to `memory/archive/<YYYY-MM>/`, and deletes the expired data (`references/memory.md`, section 1). Prints `deleted`, `moved`, `unreadRows`, `expiredArchives`, `expiredRows`. |
| `context-file --thread <conversationId>` | Prints `path` and `exists` of the context file of a mail thread (`references/drafts.md`). |
| `items [--input <file>]` | The open work of the owner in `.auto-chef/items.json`, with numbers that never change. `--input` applies an operations file: one bad operation refuses the file (exit 1). Prints `changes` and `open`, or with no `--input`, the open `items` (`references/plan-commands.md`). |
| `plan --collect <collect-file> --text <file>` | Writes the week file again from the items, the agenda of the store, the collect and the text file. Keeps the old file in `<run>/plan-before.md`. Prints `file`, `zone`, `zoneSource`, `open`, `agendaRows`, `agendaBadLines`. |
| `done --collect <collect-file> [--plugins <file>]` | Moves the cursor to the end of the collect, and keeps the message snapshot for the next `changes`. Exit 1 = refused (a collect with `ok: false`, older than the cursor, or a wrong plugin receipt: `references/receipt.md`): the cursor stays. A busy collect gives `moved: false`. |
| `snapshot --collect <collect-file> --input <file>` | Saves the drafts and the moves that the run proposed, from an input file, in `learn/snapshots/<stamp>/` (`references/learn-loop.md`, section 3). |
| `diff --collect <collect-file>` | Compares the last snapshot with the store now, and writes plain facts to `<run>/learn-facts.jsonl` (`references/learn-loop.md`, section 4). |

The `write` command is planned. Until it exists, use the commands of `ask-marcel-office-write` in `references/writes.md`: plan (`--dry-run`), one yes for the batch, apply, record the run id.

Microsoft 365: read the local store (`<workspace>/.auto-chef/store/`, made by `decant`) first, then `ask-marcel-office-read` for live data. Write mail drafts with `ask-marcel-office-write`. For the other writes, use `references/writes.md`.

## Plugins

Plugins are optional: a full run works with zero plugins. A plugin is one `.md` file in `<workspace>/.auto-chef/plugins/` that the owner writes. Each file there is on: to turn it off, move it out of that folder. `references/plugins.md` gives the format, and `references/plugin-samples.md` a sample of each.

There are four kinds: `script` and `agent` (sources), `tool` (research) and `rule` (a way to do the steps that its `steps:` line names).

At each step, give the helper agents the `rules` and the `map` of the rule plugins of that step (`steps`).

**Which rule wins**, from the first to the last:

1. The owner's answer in this run.
2. `memory/profile.md` and `memory/feedback.md`.
3. The rule plugins.
4. The text of this package.

The safety rules never lose: nothing is sent, nothing is deleted, and each write waits for the owner's yes. When a rule plugin asks for one of these, do not obey that rule, and tell the owner.

## The run

### 1. Start check

1. Run `paths`, then `check`. Then act on each list of the result:
   - `oldWorkspace`: the data is in an old folder. Stop, and give the owner one command: `Rename-Item -LiteralPath "<oldWorkspace>" -NewName ".auto-chef"`. Do nothing more.
   - `missingTools`: stop. Tell the owner the tool and how to install it. Never install a tool for the owner.
   - Sign-in: run `<auto-chef> tool ask-marcel-office-auth status`. If the owner is not signed in, or a tool message says "run `ask-marcel-office-auth login`", run `<auto-chef> tool ask-marcel-office-auth login` with the owner (a browser opens). One sign-in serves `decant`, read and write. The sign-in session ends about 24 hours after the browser sign-in (`session.endsAt` of `status`). When it ends in less than 2 hours, run `login --renew`: it asks for no password. In phase 1, do no other sign-in. When the renew fails (Microsoft asks for a password or MFA), write it in `questions.md`, and continue with the old store.
   - `missingMemory`: ask the owner for each file before the run continues. **Folder roles first**: the plan, the moves and the clean-up need them. List the real mail folders of the mailbox, and ask the owner what each folder is for (`references/memory.md`, "Folder roles" and "First start"). The first start is always with the owner.
   - `invalidPlugins`: show each file and its reason. Ask the owner: repair the file, or move it out of `plugins/`. Continue with the valid plugins.
   - `missingResearchTools`: write one line for each tool in "Need to know". The run continues: the researcher does not use that plugin.
   - `overLimit`: a warning, not a stop. In a full run, the clean-up (`references/memory.md`, "Over the limit") is the first question. In phase 1, write the warning in "Need to know" and in `questions.md`, and continue.
   - `staleFollowUps`: ask the owner to close or to keep each row (`references/memory.md`, section 2). In phase 1, write the rows in `questions.md`.
   - `storeSetUp: false`: the store has no source. Do the 3-day first sync with no question (`references/store-setup.md`, section 1), never in phase 1. Tell the owner first that the run waits for it. Then run `check` again.
   - Write commands: run `config --list` of `ask-marcel-office-write`. If a mail draft command is off, ask the owner, then turn it on (`references/writes.md`, section 7).
   - `storeSync`: obey `references/store-setup.md`, section 3.
   - `store`: when `pruneDays` is `null` and `megabytes` is over 1024, or when `keptSkip` is not empty, obey `references/store-setup.md`, section 5.
2. Read all the active memory files (`references/memory.md`).
3. Run `plugins` in each run, also in a refresh. Keep the `plugins` list, the `research` list for the researcher, and the `rules` list.

### 2. Collect

1. Run `collect` as a background command, and save its stdout in `<collect-file>`: `<auto-chef> collect --workspace <workspace> > <collect-file>`.
2. For each `agent` plugin, do its `## Collect` section now.
3. `plan` names each failed source of the collect. Write a failed `agent` plugin in "Need to know". If `ok` is false and `storeBusy` is false, the store is not updated: tell the owner (often an expired sign-in: step 1, "Sign-in"), do not move the cursor, and continue with the old store and live reads.

### 3. Change gate

1. Run `changes --collect <collect-file>`. Read `<run>/digest.md`, not the full `changes.jsonl`. Read again each plugin that `pluginsChanged` names. It gives two groups: **news** (changes from other people: to triage) and **owner's changes** (to the learn loop, and to close plan rows).
2. Chats: with a `Chats/` folder in the store, each changed chat day note is news. Do not read the chats live. With no `Chats/` folder, read the chats live with `ask-marcel-office-read` after the `since` value of `changes`. Save them, the owner's messages too, in `<run>/chats.json` for the triage.
3. Stop only when `nothingNew` is true, item 2 gives no live chat message, and `alwaysDue` is empty. Then write one line to the owner ("nothing new since <time>"), run `done --collect <collect-file>`, and stop.
4. `extensionBaseline` counts the items that a store sync added, and `pruned` the mails that a prune removed: they are not news. `baseline` is true (the first run): `changes` gives no news, and `since` is 2 days before the run. Give the triage the messages, notes and chat day notes of the last 2 days in the store. Add the live chats of item 2. Also give it the open threads of 14 days in the Inbox and the work-role folders (`references/store-setup.md`, section 4).
5. The first run after a package update: `references/store-setup.md`, section 6.
6. `changes` drops each change that `<writes-log>` names: a write of this package is not an owner's change. (`references/writes.md`, section 5).
7. Run `reading`, one reader for each pack, and `reading-check` (`references/reading.md`, section 1).

### 4. Learn loop

The run learns on two paths only (`references/learn-loop.md`). Path 1: a correction of the owner during the run is a rule at once, at any time of the run.

Path 2: before any draft, run `diff --collect <collect-file>` and read `<run>/learn-facts.jsonl` (when `snapshot` is `null`, skip path 2). Keep the owner's edits.

Record each difference of a draft against the sent mail as a candidate. Apply the rules that passed the guards, and fill the plan section "Learned since last run". A new rule replaces or merges an old rule: no memory file and no package file only grows. A draft that the owner deleted means "no answer wanted".

### 5. Triage

Start one triage helper agent (`agents/triage.md`, strong model). It sorts the reader verdicts (`<run>/reading/verdicts.md`), `<run>/chats.json` when it exists, and the plugin outputs, and writes `<run>/triage.md` and the research batches. Give it the open items: the output of `items`, in `<run>/items-open.json`. Read only `triage.md`.

Write the first version of the plan at once with the urgent items (`references/plan-commands.md`).

### 6. Research, only when necessary

Research an item only when a draft or a decision needs a fact. The triage line, the thread and the memory files do not give it with High certainty. Also research before a draft asks a person for a fact, or before a context file or plan row says "not checked". The draft asks only what the search did not find. Give each researcher and drafter the first day of the store. Start one researcher for each batch (`agents/researcher.md`, fast model), all at the same time. Give each one the `research` list of the plugins, and the rule plugins of this step (`steps: research`). Read only the `summary-<N>.md` files.

### 7. Decisions

Follow `references/decisions.md`, and obey the rule plugins of this step (`steps: decisions`). Search `memory/decisions.md` first. Ask the owner each open decision as soon as its research is ready, before the draft.

In phase 1 of a morning run, ask nothing: write each question to `<run>/questions.md` ("Two phases"). Record each answer in `memory/decisions.md` at once.

### 8. Mail clean-up

In each run with a plan, the main run sorts each Inbox thread of `inboxFile` by the folder roles (`references/writes.md`, section 8). A run that is not a refresh also sorts the other folders. The triage or a helper agent can do the sort, never a drafter. The main run checks the result. Write each thread in `cleanUp` of the text file (`references/plan-commands.md`), and the clean-up section (`references/plan.md`, section 4). The moves are the last question of the run (step 11).

Also list the files with no access (`noAccessFile` of `changes`), and give their requests to one drafter of step 9 (`references/access.md`).

### 9. Write agents

Start one drafter for each topic group (`agents/drafter.md`, fast model), all at the same time. One writer for each draft. They write the mail drafts and their context files, and the Teams texts. They also write the write plans of the tasks and the calendar drafts (`agents/drafter.md`). Documents: `references/drafts.md`, section 7.

Mail drafts and Teams texts are not sent, so they need no yes. All other writes, except a delete or remove, go into one batch: the write plans of the tasks and the calendar drafts. Ask one yes for the batch, then apply. Record each run id (undo). Add one line to `<writes-log>` for each write of the run, the mail drafts too (`references/writes.md`, section 5).

### 10. Plan file and registers

Write the plan with the plan commands (`references/plan-commands.md`), and obey the rule plugins of this step (`steps: plan`).

Read the Inbox, Sent Items and the drafts one more time right before the last write. Then update the registers: `memory/follow-ups.md` (the waiting items), `memory/key-dates.md` (new deadlines), `memory/decisions.md` (answers of this run).

### 11. Close

1. Write the input file of `snapshot` (`references/learn-loop.md`, section 3), and run `snapshot --collect <collect-file> --input <file>`.
2. Write the plugin receipt (`references/receipt.md`), and run `done --collect <collect-file> --plugins <run>/plugins-input.json`. If it refuses the collect (exit 1), the cursor stays: write the reason in "Need to know", and the next run reads the same changes again.
3. Run `tidy`. Tell the owner each row in `unreadRows`. If `expiredArchives` is not empty, ask the owner before you run `tidy --delete-archives`.
4. Give the owner a short answer: what changed, the day in compact form, and the drafts with their links. Add the write plans that wait for a yes, and the link to the plan file. Ask each decision that is still open as a choice question, never as a line only. End with one line for each rule and agent plugin: applied, not due or failed.
5. At the end of the first run, offer the other sources and the size limit (`references/store-setup.md`, sections 2 and 5).
6. Last, ask the clean-up question with the counts of the plan (`references/writes.md`, section 8).

## Two phases

A morning run can start with no owner, from a scheduled run. Then it has two phases. Phase 1 asks nothing. Phase 2 starts when the owner opens it.

**Phase 1** ("run auto-chef phase 1"):

1. Do steps 1 to 6. The first start is always with the owner: when `check` gives `oldWorkspace`, `setUp: false`, `storeSetUp: false` or a `missingMemory` list, stop after step 1, and write the reason in `<pending-file>`.
2. Do step 7 with no question: write each open question to `<run>/questions.md`. For each question: its context (`references/decisions.md`, section 3), 2 to 4 options with their risks, and the recommended option first with its reason.
3. Do step 8, and step 9 for the items that wait for no decision: the mail drafts and the Teams texts. Write the write plans, but do not apply them: the batch needs the owner's yes. The clean-up question is the last question of `questions.md`.
4. Write the plan (step 10). Each open question is a `decision` item.
5. Run `snapshot` (step 11), then run `done --collect <collect-file>`.
6. Write `<pending-file>`: the run folder, the end time of phase 1, the count of questions, and the write plans that wait.

**Phase 2** ("continue auto-chef", or the owner opens the session of phase 1):

1. Read `<pending-file>` to find the run folder of phase 1. If the file does not exist, no phase 1 is open: do a full run.
2. If phase 1 ended more than 4 hours ago, do step 2 (collect) and step 3 (change gate, with `reading --after <phase 1 run>`) again before the questions. Also do the Inbox sort of step 8 again. Give the triage only the new changes, and add them to the same plan. Remove each question that a new message answered.
3. Ask the clean-up of the files over their limit first. Then ask the owner the questions of `questions.md`, the most urgent first. Record each answer (step 7).
4. Do step 9 for the items that waited: the last drafts, then the write batch with one yes.
5. Do steps 10 and 11. End with `done` and the receipt (`references/receipt.md`). Delete `<pending-file>` at the end.

## Modes

- **Full run** (first run of the day or "make the plan"): all steps in one session. Ask each question as soon as it is ready.
- **Morning run** (a scheduled run, then the owner): the two phases above.
- **Refresh** ("update the plan", same day): a delta run. `plan` writes the same week file again. For each new action or decision row, read as `references/checks.md`, section 6, says. Check each open draft: still valid / update / overtaken (marked "OLD DRAFT – DELETE").
- **One mail** ("answer this mail"): no collect and no plan. Research, decision, one drafter, snapshot. No plugin receipt.
- **A helper agent stops early**: read the files it wrote in `<run>` and compare the Drafts folder with its task list. Give only the missing items to a new helper agent. Do not start the same brief again on the same drafts.
- **The owner says a mail is sent**: check Sent Items, then the three actions of `references/plan.md` ("After a send").

## References

| File | Read it when |
|:---|:---|
| `references/plan.md` | You decide what is an action, and you write the plan and the clean-up. |
| `references/drafts.md` | You write or brief a mail draft, a Teams text or a document. |
| `references/decisions.md` | An item needs a choice of the owner, or the run has open questions. |
| `references/learn-loop.md` | Step 4, and each time the owner corrects an output. |
| `references/memory.md` | Step 1, and each time you write a memory file. |
| `references/plan-commands.md` | You run `items` or `plan`. |
| `references/writes.md` | Any write other than a mail draft. |
| `references/permissions.md` | A delete, a remove, a command that is off, or "do it by hand". |
| `references/store-setup.md` | `check` gives `storeSetUp: false` or `storeSync`, and at the end of the first run. |
| `references/checks.md` | You read an item in full, or you write a context file or a plan row. |
| `references/reading.md` | Step 3: the readers and the skip rules. |
| `references/access.md` | Step 8, and each time a read gives "access denied". |
| `references/plugins.md` | The owner adds or changes a plugin, or `check` lists an invalid plugin. |
| `references/receipt.md` | Step 11, and each time `done` refuses the plugin receipt. |
| `references/harnesses.md` | You make or change a scheduled run, or one did not start. |
| `agents/*.md` | You start a helper agent: give it the path of its brief. Without helper agents, do the brief yourself. |
