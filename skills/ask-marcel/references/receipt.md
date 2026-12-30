# The plugin receipt

`done` closes a run only when the run gives an account of each rule and agent plugin. This file tells how to write that account.

## 1. When

- Write the receipt in each run that runs `done`, when `plugins` gives a rule or agent plugin. With no rule or agent plugin, run `done` with no `--plugins`.
- A `script` plugin, a `tool` plugin and a plugin in `invalid` need no entry.
- A one-mail run runs no `done`, so it has no receipt. Still obey the rule plugins of its steps.
- When `nothingNew` is true, only the plugins of `alwaysDue` need an entry. When `alwaysDue` is empty, the run stops with no receipt (`INSTRUCTIONS.md`, step 3).

## 2. The file

Write `<run>/plugins-input.json`, then run `done --collect <collect-file> --plugins <run>/plugins-input.json`.

```json
{ "plugins": [
  { "name": "plan-copy", "hash": "3f9a0c11b2de", "result": "applied", "proof": "file \"2026-12-08 plan 1254.md\" on the task" },
  { "name": "meeting-notes", "hash": "5d20b7c4e1f8", "result": "applied", "proof": "a plan row for each follow-up",
    "files": [".marcel/data/meeting-notes/2026-12-08-review.md"] },
  { "name": "team-goals", "hash": "a81c44e09f72", "result": "not-due", "why": "no 1:1 in the next 24 hours" }
] }
```

| Field | Rule |
|:---|:---|
| `name` | The name of the plugin, as `plugins` gives it. |
| `hash` | The `hash` that `plugins` gave when you read the plugin. Never change a hash by hand. |
| `result` | `applied`, `not-due` or `failed`. |
| `proof` | For `applied`: what the run left, as the Proof line of the plugin says. For example a plan line, a file, or a sentence of the close answer. |
| `files` | The files that the plugin left in this run, by a path from the workspace or a full path. For an `agent` plugin with `applied`, always: `[]` when it left no file. For a `rule` plugin, only when it left files. |
| `why` | For `not-due` and `failed`: the reason, in one short sentence. |

**Never type a count of files or documents in `proof`.** Name the files in `files`: the length of the list is the count. `done` looks at each file. It must be there, and it must be newer than the start of the collect. `done` cannot know if you read a file, so write in `proof` only what you did.

Write `applied` only with a real proof. When the run could not apply a plugin, write `failed` and the reason. A plugin with `always: true` is due in each run, and the run decides if the time is correct: `applied` or `not-due`.

`done` writes the receipt (`plugins-applied.json`). Never write that file yourself.

## 3. Phase 1 and phase 2

In phase 1, a plugin of a step that waits for the owner is `not-due`, with the reason "phase 2". Phase 2 always ends with `done` and a new receipt. With no new collect, give `done` the collect of phase 1. Then `done` checks the receipt, but does not move the cursor: it prints `moved: false`, "the run was closed before: only the receipt is new".

## 4. When `done` refuses

The cursor stays, and no file changes. Correct the cause, then run `done` again.

| Message | Cause | Do this |
|:---|:---|:---|
| "no receipt for: <names>" | No `--plugins`, or no entry for these plugins | Do the steps of these plugins. Add their entries. |
| "no rule or agent plugin named: <name>" | A typo, a script or tool plugin, or a plugin that got a no in this run | Correct the name, or remove the entry. |
| "the plugin file changed, and it waits for the yes ..." | The file, or its program, changed after the owner's yes | With the owner: show it, ask, `plugins approve <name> --shown <fingerprint>` (`plugins.md`, section 1), do its step again, and write the entry with the new hash. After a clear no: `plugins --refuse <name> --shown <fingerprint>`, then remove the entry. In phase 1: remove the entry, and write the plugin in `questions.md` and in "Need to know". |
| "changed during the run: <name>: ..." | The plugin file changed after you read it | Run `plugins`, read the plugin again, and do its step again. Then write the entry with the new hash. |
| "<name>: an agent plugin that is applied needs files ..." | No `files` | Add the list, or `[]`. |
| "<name>: files names <path> ..." | The file is not there, is older than the collect, or is named two times | Name only the files that this run wrote. If the step was not done, do it now. |
| "this run read changes and made no plan ..." | `plan` did not run, or it refused the text | Make the plan (`plan-commands.md`), then run `done`. |
| "<name>: applied needs proof", or "needs why" | A missing field, or another result | Add the field. |

`--no-receipt "<reason>"` closes the run with no entry. Use it only when the owner says so, with the owner's reason. The next plan shows it.

`--no-plan "<reason>"` closes a run that read changes and has no plan. It is not a way around a refusal: the owner must say in this conversation that he wants no plan, and the reason is his. **First put each open point of the news into `items`** (`plan-commands.md`): after this close the news counts as read, and no later run gives it again. Tell the owner so. While another run is open, `done` refuses it: make the plan. With nobody there (phase 1, a scheduled task), never use it: do not run `done`, and the next run reads the same changes again.

## 5. The close answer and the plan

- End the close answer with one line for each rule and agent plugin: its name, and applied, not due or failed with the reason. A count in this line is the length of `files`.
- The code writes the plan header line "Plugins (last close ...)". It also writes the "Need to know" bullets of a `failed` entry and of a close with no receipt. Do not write them again.
- `noProof` of `check`: write each name in "Need to know". Offer the owner a Proof line for it (`plugins.md`, section 3).
- `pluginsChanged` of `changes`: read each named plugin again before its step. Give the list to the triage.
