# Help for the writes

Read this file when a write command is off, or when a `write` command does not exit with 0.

## 1. A command that is off

`config --list` of `ask-marcel-office-write` prints each command with its group and its state (`on` or `off`). It changes nothing. `config --enable <names>` turns on the commands that it names, with commas and no spaces between the names. Only the main run changes the configuration, and only after a yes of the owner in this run.

`write plan` works with a command that is off, because it does dry runs only. `write apply` stops before the first write, and names the commands.

| When | Question to the owner | The command names of the row |
|:---|:---|:---|
| Start check: a mail draft command is off | "Can Ask Marcel create unsent mail drafts in your mailbox? It never sends." | `create-mail-draft`, `create-reply-draft`, `create-forward-draft`, `update-mail-draft`, `add-mail-draft-attachment` |
| The batch has a mail move | "Can Ask Marcel move mails? It deletes nothing." | `move-mail-message` |
| The batch has a To Do task | "Can Ask Marcel add, update, close and move your To Do tasks?" | `apply-todo-ops` |
| The batch has a Planner task | "Can Ask Marcel add and update Planner tasks?" | `create-planner-task`, `update-planner-task`, `update-planner-task-details` |
| The batch has a calendar draft | "Can Ask Marcel create calendar drafts with no attendees? They invite nobody." | `create-calendar-draft`, `update-calendar-draft` |
| A separate write (`writes.md`, section 6) | "Can Ask Marcel mark these mails unread?", or "Can Ask Marcel attach files to your calendar drafts?" | `mark-mail-message`, or `add-calendar-draft-attachment` |

The first row is a question of its own. In phase 1, write it in `questions.md` and change nothing. Each other row is one line in the question of the batch, or of the separate writes: never a second question.

On the owner's yes, turn on the names of the row that are off. The run does this itself: do not ask the owner to type a command. On a no, take the lines of that row out of the batch with `--without`, and write them as text in the plan.

- Never `--enable all`, and never a group name: a group turns on more commands than the question names, and most groups hold a delete or remove command.
- Never `--enable` a `delete-*` or `remove-*` command, except as `permissions.md`, section 3, says: for the call only, and off after it. No row above turns one on.
- `config --list` gives `apply-todo-ops` the effect `delete`, because one of its ops can delete. The batch refuses that op. Use the command only through the batch.
- Never `--disable` or `--reset` without the owner's words, except as that section says.

## 2. The lines that `write apply` did not do

`notDone` gives the number, the state and the reason of each line. Tell the owner each one in plain words.

| `state` | What it means | What to do |
|:---|:---|:---|
| `stayed` | Nothing changed. A newer mail came in the thread, the item changed after `write plan`, the dry run gave an error, or the new mails could not be read. | Say the reason. Propose the write again in the next run. |
| `failed` | Microsoft 365 refused the write before a change: no access, not found, or too many requests. | For too many requests, run the same command again later. For another reason, tell the owner. |
| `partial` | Some items of the line changed, and some did not. | Say what stayed. Do not write the line again. |
| `unknown` | The write possibly changed the item: it was interrupted, or it gave no clear answer. It has no undo. | Look at the item. Never write the line again before you know. |
| `refused` | The dry run of `write plan` refused the line, or a different batch of this run did it already. | Say the reason. For a wrong entry, correct `ops.json` for the next run. |

The same command, started again, tries only the lines `planned`, `stayed` and `failed`. It never writes a finished line two times.

## 3. The lines that `write undo` did not bring back

- `noUndo`: the write has no run id, for example an `unknown` line. Look at the item, and tell the owner what to change by hand.
- `complete: false`: some items changed after the write, or they are not there. The undo passes over them, so that a later change of the owner is not lost. Tell the owner each one, from `items`.
- A mail that comes back gets a new id. A batch older than 30 days has no undo.
