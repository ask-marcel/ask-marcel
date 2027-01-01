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
| `failed` | Microsoft 365 refused the write before a change: no access, not found, or too many requests. Or the dates of a task did not come in the time zone of the mailbox. Or an earlier move of the same task is still open: this try changed nothing, but the earlier one can have made the copy. | For a move of a To Do task, see below first. For too many requests, run the same command again later. For the dates, run it again at once, one time: it tries only the lines that are not done. Never send the owner to To Do before that. For another reason, or when it fails again, tell the owner. |
| `partial` | Some items of the line changed, and some did not. | Say what stayed. Do not write the line again. |
| `unknown` | The write possibly changed the item: it was interrupted, or it gave no clear answer. It has no undo. | Look at the item. Never write the line again before you know. |
| `refused` | The dry run of `write plan` refused the line, or a different batch did it already. | Say the reason. For a wrong entry, correct `ops.json` for the next run. |

The same command, started again, tries only the lines `planned`, `stayed` and `failed`. It never writes a finished line two times.

**A move of a To Do task that did not end.** To Do has no real move: the tool makes a copy in the new list, then deletes the task in the old one. After a stop between the two, the task can be in both lists, and Microsoft can still delete the old one some minutes later. So this order holds for each move that is `failed` or `unknown`:

1. **Wait 10 minutes** after the try. Before that, ask nothing about the two tasks, and let nobody delete one: the other one can go a moment later, and then the task is lost.
2. **Look in both lists** with `list-todo-tasks`. Never say "nothing changed" before you looked.
3. Do what the table says.

| The task is | What to do |
|:---|:---|
| only in the new list | The move is done. Say so. |
| only in the old list | The move is not done. Run the same command again (an `unknown` line: propose the move in the next run). If the owner wants the task to stay, take the line out, see below. |
| in both lists | Line `failed`, first time: run the same command again. On the same computer it ends the earlier move and makes no second copy. On another computer than the first try, do not run it again: ask which one to keep. When the task is still in both lists, or the line is `unknown`: say which one is complete, and ask which one to keep. The owner deletes the other one in To Do, or you do it after a yes (`permissions.md`). |

**Take a settled line out.** When the owner keeps the task in the old list, or moved it by hand, give `--without <n>` for a `failed` line the next time that you run the command. The batch remembers it. Without it, the command moves the task after all. An `unknown` line needs nothing: the command never starts it again, and it stops when you name that line in `--without`. Do not propose a settled move in the next run.

**Another run is at work** (`reason`): wait 10 minutes, then run the same command again. Only when the second try gives the same message, ask: "Is Ask Marcel at work in another window or on another computer? If you are sure that it is not, may I remove the mark of the stopped run?" Only on a clear yes, delete the one file that this message names, and only when its name ends with `.lock`. On "I don't know", leave it: the owner moves the task by hand in To Do.

**The note of an earlier run is not readable** (`reason`): never delete that note (`.json`). Look in both lists as above. The owner moves the task by hand in To Do.

In your words to the owner, give the title of the task and the names of the lists. Never give an id, a file path or words such as "journal" or "CLI". Example, after the 10 minutes: "The task "Send the offer" is in both lists, Tasks and Later. Both are complete. Which one shall I keep?"

## 3. The lines that `write undo` did not bring back

**No batch id**, for example in a new session: each `<workspace>/.marcel/writes/<id>.json` is a batch. Its name is its time in UTC, and its `lines` have a `title`, a `kind` and a `state`. Take the newest one with a line that fits the words of the owner. Before you ask for his yes, say the day in his time and the titles. `<ask-marcel>` is in `INSTRUCTIONS.md`, "Paths and commands".

An undo worked only when the `status` of each item is `undone` or `already-undone`. Look at it each time: a separate `undo <runId> --apply` ends with exit 0 also when it put nothing back. Never say "it is back" before that.

- `noUndo`: the write has no run id, for example an `unknown` line. Look at the item, and tell the owner what to change by hand.
- `status` `changed` or `missing`: the item changed after the write, or it is not there. The undo passes over it, so that a later change of the owner is not lost. Tell the owner each one, from `items`.
- `status` `failed`: the item did not come back, or not completely. This holds for a task, a file of a draft, a calendar draft and a Planner task. Read its `reason`:
  - "Wait 10 minutes", or "Both stay for now": wait 10 minutes, then run the same undo again. It ends the work: do not ask which one to keep, and delete nothing yourself. On the same computer it makes no second item.
  - A copy can be there already: wait 10 minutes after the last try, look at both items, say which one is complete, and ask which one to keep. For a task that was moved, the undo is done when it is only in the old list. When the owner settled it, do not run this undo again.
  - Another reason, for example no access: tell the owner.
- Another undo is at work: do as for "Another run is at work" in section 2, with the same undo in place of the command.
- No `items`: the undo did not start, or it gave no clear answer. `reason` says why. Look at the item, then run the same undo again.
- **The plan after an undo.** First correct `cleanUp` in `plan-text.json`, or the plan proposes the same move again: take each thread that came back out of `moves` and put it in `stay`, with the reason "you took it back". Take one of `otherMoves` out, and put it nowhere: `stay` is for the Inbox only. Then make the plan again as in `writes.md`, section 1, step 4, only when the batch is of the newest run, and on the day of that run. Else make no plan: an old text would take the place of a newer plan. Tell the owner what came back.
- A mail that comes back gets a new id. A batch older than 30 days has no undo.
