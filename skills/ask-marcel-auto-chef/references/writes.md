# Writes other than mail drafts

Mail drafts go through `ask-marcel-office-write` (unsent). The tasks, the calendar drafts and the mail moves go through the write batch of auto-chef: `write plan`, one yes, `write apply`. `write undo` puts them back. Never start these writes with the write tool itself: the batch checks each item again right before its write. Section 6 has the writes that the batch does not take.

## 1. The write batch

1. **Input.** Each drafter writes `<run>/writes/<group>/ops.json` (section 4). The main run writes the tasks of the clean-up in `<run>/writes/clean-up/ops.json`. `plan` writes the moves in `<run>/moves.json`.
2. **Plan.** After the last `plan` of the run: `<auto-chef> write plan --collect <collect-file>`. It does a dry run of each line and changes nothing in Microsoft 365. It prints `batch` (the id), `table` (the file for the owner), `planned` and `refused`. With `batch: null`, there is nothing to write: ask nothing. Exit 3 = some lines are refused: give each reason with the question.
3. **One yes for the batch.** Make sure that each change of the table is correct. Then ask the question of section 8. The owner can take out lines. A delete or a remove is never in the batch (`permissions.md`).
4. **Apply.** After the yes: `<auto-chef> write apply --batch <id>`, with `--without 3,7` for the lines that the owner took out. Never in phase 1.
   - Exit 3: tell the owner each line of `notDone` with its reason. `stayed` = the item changed after the plan, or a newer mail came: propose it again in the next run. `unknown` = the write possibly happened: look at the item, and do not write it again.
   - Exit 1: the message gives the cause (often a sign-in, or a command that is off: section 7). Correct it, then run the same command again: it continues with the open lines.
5. **Undo.** `<auto-chef> write undo --batch <id>` shows what comes back. `--apply` does it, after the owner's yes. `--lines 3,7` takes only these lines. Tell the owner each line of `noUndo`.

**When your harness refuses a write**, do not try it another way. Put it in each plan as one question (a `decision` item: "Waits for your yes: a card in <plan>") until the owner answers. This yes counts for the write: no second question.

## 2. What the run can write

| Write | Through | Rules |
|:---|:---|:---|
| Mail move | The batch | From `cleanUp` of the plan, in three levels (section 8). `write apply` keeps a thread with a newer mail where it is. A moved message gets a new id. |
| Mark unread | Section 6 | Only on the owner's ask. |
| To Do task | The batch | Add, new date, close (with evidence), move. A delete: `permissions.md`. A merge in the owner's own lists closes the duplicate. Each task has a date. |
| Planner task | The batch. An assignment of another person: section 6 | Add, new date, close. **No merge and no close of a duplicate in a shared plan**: other people see it. Give it a new date. Assigning another person can send a notice: get the owner's yes for each assignee. The dry run refuses a person who is not a member of the plan (`planner_assignee_not_in_plan`): tell the owner, and assign nobody. |
| Calendar draft | The batch. A series: section 6 | The prep block before each meeting and the actions block after it. A draft event with NO attendees and the subject prefix `[DRAFT] `. No names of attendees in the body: they go in the plan row. The owner sends the invite. Update only the drafts that these commands made. A series (`--repeat`) only on the owner's ask. To delete an old calendar draft, ask the owner (`permissions.md`): its undo does not bring back its files, the format of its body, or the changes of single dates of a series. |
| Attachment on a draft | Section 6 | Only on an unsent mail draft or a calendar draft of this tool, only files that the owner named or confirmed (for example a deck; never on a block of a private event). To remove a file: `permissions.md`, section 6. |

## 3. What the run never does

- Send or forward a mail. No command can do it.
- Post in Teams.
- Send an invitation, or add attendees to an event.
- Call Microsoft Graph directly, or read the token cache.
- Use the retired guarded scripts, or edit the deny rules of the settings. If a command needs a change, tell the owner.
- Type a password, or weaken a safety rule of the package.

A yes of the owner does not change this list. A delete or a remove needs the owner's yes for each item (`permissions.md`).

## 4. Files

- Write the input files (ops JSON, id files) in `<run>/writes/`, with a file tool (on Windows PowerShell 5.1, `Set-Content` damages non-ASCII text).
- `ops.json` has the lists `todo`, `calendar` and `planner` (the form of `calendar`). The owner reads each `why`. One wrong entry refuses the file.

```json
{
  "todo": [{ "why": "You promised it on Monday", "op": { "op": "add", "list": "Tasks", "title": "Send the offer", "due": "2026-12-18" } }],
  "calendar": [{ "why": "Prep for the review", "command": "create-calendar-draft", "options": { "subject": "[DRAFT] Prep: review", "start": "2026-12-17T09:00", "end": "2026-12-17T09:30" } }]
}
```

- `op`: an `add`, `update` or `move` of `apply-todo-ops`. `command`: `create-planner-task`, `update-planner-task`, `update-planner-task-details`, `create-calendar-draft` or `update-calendar-draft`. `options`: the options of the command with no `--`, each value as a text. `ask-marcel-office-write docs <command>` gives them.
- The moves come only from `cleanUp`: never match a thread by its subject.

## 5. Write log

`changes` drops each change that `<workspace>/.auto-chef/writes.jsonl` names. `write apply` and `write undo` add their own lines. The main run adds one line by hand for each other write, right after it: a mail draft created or updated (from the drafts files of the helper agents: `key` is the `internetMessageId`), and each write of section 6. If the digest still shows a write of this package, drop it by hand.

Line format: one JSON object, for example `{"at":"2026-11-30T09:15:00Z","kind":"mail-moved","key":"<id@example.com>","folder":"Archive"}`. `at` is the time of the write in UTC. `kind` says what the run did (`draft-created`, `mail-moved`). `key` is the `internet_message_id` of a mail or a draft. `id` is the id of a task, an event or a draft, from the answer of the write. A task or event that changed again more than 5 minutes later is news. A Planner card says no time: the digest marks its line, so compare the card with what the run wrote. Only a line with `at` after the cursor counts.

## 6. The writes that the batch does not take

Only the main run does them, never a helper agent. Start `ask-marcel-office-write` with its `command` array from `paths` (`INSTRUCTIONS.md`, "Paths and commands"), with an argument array and `--output json`, never as one shell string. For each one: run it with `--dry-run`, ask the owner's yes, run it with no `--dry-run`, and give the owner the `runId`. `undo <runId>` shows its undo, then `undo <runId> --apply` does it.

- Mark unread: `mark-mail-message --ids-file <file> --read false`.
- Attachments: `add-mail-draft-attachment --message-id <draftId> --file <file>`, or `add-calendar-draft-attachment --event-id <eventId> --file <file>`, one call for each file.
- An assignment of a Planner task to another person: `update-planner-task` with `--notify-others true`.
- A series of calendar drafts: `create-calendar-draft --repeat` (`docs create-calendar-draft`).
- A command whose name starts with `delete-` or `remove-`: only as `permissions.md` says.

## 7. The configuration of the write tool

`config --list` prints each command with its group and its state (`on` or `off`). It changes nothing. `config --enable <names>` turns on the commands that it names, with commas and no spaces between the names. Only the main run changes the configuration, and only after a yes of the owner in this run.

| When | Question to the owner | The command names of the row |
|:---|:---|:---|
| Start check: a mail draft command is off | "Can auto-chef create unsent mail drafts in your mailbox? It never sends." | `create-mail-draft`, `create-reply-draft`, `create-forward-draft`, `update-mail-draft`, `add-mail-draft-attachment` |
| The first write batch with a mail move, or the first mail mark | "Can auto-chef move mails and mark them unread? It deletes nothing." | `move-mail-message`, `mark-mail-message` |
| The first write batch with a To Do task | "Can auto-chef add, update, close and move your To Do tasks?" | `apply-todo-ops`, `create-todo-task`, `update-todo-task`, `complete-todo-task`, `move-todo-task` |
| The first write batch with a Planner task | "Can auto-chef add and update Planner tasks?" | `create-planner-task`, `update-planner-task`, `update-planner-task-details` |
| The first write batch with a calendar draft | "Can auto-chef create calendar drafts with no attendees? They invite nobody." | `create-calendar-draft`, `update-calendar-draft`, `add-calendar-draft-attachment` |

On the owner's yes, turn on the names of the row that are off. The run does this itself: do not ask the owner to type a command. On a no, write the items of that row as text in the plan.

- Never `--enable all`, and never a group name: a group turns on more commands than the question names, and most groups hold a delete or remove command.
- Never `--enable` a `delete-*` or `remove-*` command: `permissions.md`, section 3, gives a yes to its own calls only.
- `config --list` gives `move-todo-task` and `apply-todo-ops` the effect `delete`. Use them only through the batch.
- Never `--disable` or `--reset` without the owner's words, except as that section says.
- In phase 1, change nothing: write the question in `questions.md`.

## 8. Mail moves: three levels

The owner approves rules, not each mail. Each proposed move gets one level:

| Level | When | What the run does |
|:---|:---|:---|
| 1, rule | The move matches a move rule of `folder-rules.md`. | One line in the question: the rule and its count. |
| 2, one yes | The run is sure (High certainty), and no rule matches. | One line in the question for each target folder. |
| 3, stays | The run is not sure. | The mail stays where it is. The plan shows the proposed folder beside it. No question. |

**Moves with no rule.** Each sure move with no rule is level 2. A move rule only saves a line in the question.

**A sure move.** The run picks the target folder by its role in `folder-rules.md`, never by its name. A move is sure when the thread matches a row with High certainty. If not, it is level 3:

| The thread | Target folder |
|:---|:---|
| The owner answered it, and it waits for a person. | The waiting-for-others role. Add its row in `memory/follow-ups.md`. |
| It is closed, or it is for information only (a newsletter, a notification, a thread that ended). | The archive role, with the one-sentence summary (`plan.md`, section 4). |
| The owner must act on it. | The own-action role. |

A folder with no role is never a target. When the owner has no folder for a role, skip that role. Say so one time in the clean-up section.

**The question.** Ask one question for the full batch, last in the run. With no batch, ask no question: the last line of the answer gives the counts of `cleanUp`.

Show counts, not lists: "3 tasks, 2 calendar drafts, 12 mails to 3 folders", then one line for each target folder (the count and two example subjects), then the link to `table`. The owner can take out a folder or single lines.

In phase 1, only write the question, as the last question of `questions.md`. When commands of the batch are off, the same yes holds the permission: "Yes, and allow mail moves" (section 7).

**A new rule and a correction:** `learn-loop.md`, section 5.

**Undo.** After `write apply`, the answer gives the id of the batch and the words that undo it: "undo the moves".

**Fixed limits.** No rule can change these:

- Never a move to Deleted Items, Junk or Outbox.
- A mail with an open action moves only to a folder with a work role.
- One question for the batch in each run.

