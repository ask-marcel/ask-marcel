# Writes other than mail drafts

Mail drafts go through `ask-marcel-office-write` (unsent). The other writes will go through the write port (`write plan`, `write apply`, `write undo`). Until then, use the commands of section 6, each with the three steps.

## 1. The three steps

1. **Plan (read-only).** Run the command with `--dry-run`. It reads the current state and shows each change. Save its JSON answer as the plan file in `<run>/writes/`.
2. **One yes for each batch.** Put the write plans of the run (tasks, calendar drafts, attachments) in one batch. The mail moves are not in the batch: they are the last question of the run (section 8). Show the batch to the owner as one short table for each kind, with the plan file links. Ask one yes for the batch. The owner can take out single lines. Make sure that each change is correct. A delete or a remove is never in the batch (`permissions.md`).
3. **Apply.** Run the same command with no `--dry-run`. Write down the `runId` of its answer, in the clean-up section of the plan and in the clean-up file.

If a change is wrong: `undo <runId>` (a dry run), then `undo <runId> --apply`.

**When your harness refuses a write**, do not try it another way. Put it in each plan as one question (a `decision` item: "Waits for your yes: a card in <plan>") until the owner answers. This yes counts for the write: no second question.

## 2. What the run can write

| Write | Through | Rules |
|:---|:---|:---|
| Mail move | `move-mail-message`, `move-mail-thread` | In the clean-up question, in three levels (section 8). One plan for each target folder. Before the plan, list the Inbox and Sent Items again: a newer mail of a thread stays where it is, with a proposed folder in the answer. A moved message gets a new id. |
| Mark unread | `mark-mail-message` | Only on the owner's ask. |
| To Do task | `apply-todo-ops` or the single To Do commands | Add, new date, close (with evidence), move. A delete: `permissions.md`. A merge in the owner's own lists closes the duplicate. Each task has a date. |
| Planner task | the Planner commands | Add, new date, close. **No merge and no close of a duplicate in a shared plan**: other people see it. Give it a new date. Assigning another person can send a notice: get the owner's yes for each assignee. The dry run refuses a person who is not a member of the plan (`planner_assignee_not_in_plan`): tell the owner, and assign nobody. |
| Calendar draft | the calendar draft commands | The prep block before each meeting and the actions block after it, in the batch. A draft event with NO attendees and the subject prefix `[DRAFT] `. The planned attendees go into the body as text. The owner sends the invite. Update only the drafts that these commands made. A series (`--repeat`) only on the owner's ask. To delete an old calendar draft, ask the owner (`permissions.md`): its undo does not bring back its files, the format of its body, or the changes of single dates of a series. |
| Attachment on a draft | `add-mail-draft-attachment`, `add-calendar-draft-attachment` | Only on an unsent mail draft or a calendar draft of this tool, only files that the owner named or confirmed (for example the deck of a meeting on its prep block). To remove a file: `permissions.md`, section 6. |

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
- The clean-up JSON files of the plan (`plan.md`, section 4) are the source of the write plans: build one ids file for each target folder from the message ids (`id`) of `moves.json`, and one ops file from `tasks.json`. Never match a thread by its subject.

## 5. Write log

`changes` drops each change that `<workspace>/.auto-chef/writes.jsonl` names, so that the learn loop does not learn from the writes of this package. Add one line to this file for each write of the run: a mail draft created or updated, a mail moved, a task added or changed, a calendar draft. The main run adds the lines right after each write: from the reports of the drafters (the draft ids) and from the answer of each apply step (the ids and the run id). If the digest still shows a write of this package (a draft of the last snapshot, or a line of this file), drop it by hand.

Line format: one JSON object, for example `{"at":"2026-11-30T09:15:00Z","kind":"mail-moved","key":"<id@example.com>","folder":"Archive"}`. `at` is the time of the write in UTC (a line with no `at` is skipped). `kind` says what the run did (`draft-created`, `mail-moved`, `task-added`). `key` is the `internet_message_id` of a mail or a draft. `id` is the id of a task, an event or a draft, from the answer of the write. A task or event that changed again more than 5 minutes later is news. A Planner card says no time: the digest marks its line, so compare the card with what the run wrote. Only a line with `at` after the cursor counts.

## 6. The commands of `ask-marcel-office-write`

Only the main run uses these commands, at steps 8 and 9 of the run. A helper agent never uses them. Start `ask-marcel-office-write` with its `command` array from `paths` (`INSTRUCTIONS.md`, "Paths and commands"). Run each command with an argument array and `--output json`, never as one shell string. `ask-marcel-office-write docs <command>` gives the options of a command. A command that the tool configuration turns off fails. Section 7 says how to turn it on.

- Mail move: `move-mail-message --ids-file <file> --to <folder>`, or `move-mail-thread --conversation-id <conversationId> --from <folder> --to <folder>`.
- Mark unread: `mark-mail-message --ids-file <file> --read false`.
- To Do: `apply-todo-ops --file <ops.json>` for a batch (ops `add`, `update` and `move`, and `delete` only as `permissions.md` says), or `create-todo-task`, `update-todo-task`, `complete-todo-task` and `move-todo-task`. The ops format: `ask-marcel-office-write docs apply-todo-ops`.
- Planner: `create-planner-task`, `update-planner-task` (a new date with `--due`, a close with `--status completed`) and `update-planner-task-details`. An assignment to another person needs `--notify-others true`.
- Calendar drafts (no attendees): `create-calendar-draft` and `update-calendar-draft`. The planned attendees go in `--planned-attendees`. A series: `--repeat` (`docs create-calendar-draft`).
- Attachments: `add-mail-draft-attachment --message-id <draftId> --file <file>`, or `add-calendar-draft-attachment --event-id <eventId> --file <file>`, one call for each file.
- Undo: `undo <runId>` shows the undo, then `undo <runId> --apply` does it.
- A command whose name starts with `delete-` or `remove-`: only as `permissions.md` says.

## 7. The configuration of the write tool

`config --list` prints each command with its group and its state (`on` or `off`). It changes nothing. `config --enable <names>` turns on the commands that it names, with commas and no spaces between the names. Only the main run changes the configuration, and only after a yes of the owner in this run.

| When | Question to the owner | The command names of the row |
|:---|:---|:---|
| Start check: a mail draft command is off | "Can auto-chef create unsent mail drafts in your mailbox? It never sends." | `create-mail-draft`, `create-reply-draft`, `create-forward-draft`, `update-mail-draft`, `add-mail-draft-attachment` |
| The first clean-up question, or the first write batch with a mail mark | "Can auto-chef move mails and mark them unread? It deletes nothing." | `move-mail-message`, `move-mail-thread`, `mark-mail-message` |
| The first write batch with a To Do task | "Can auto-chef add, update, close and move your To Do tasks?" | `apply-todo-ops`, `create-todo-task`, `update-todo-task`, `complete-todo-task`, `move-todo-task` |
| The first write batch with a Planner task | "Can auto-chef add and update Planner tasks?" | `create-planner-task`, `update-planner-task`, `update-planner-task-details` |
| The first write batch with a calendar draft | "Can auto-chef create calendar drafts with no attendees? They invite nobody." | `create-calendar-draft`, `update-calendar-draft`, `add-calendar-draft-attachment` |

On the owner's yes, turn on the names of the row that are off. The run does this itself: do not ask the owner to type a command. On a no, write the items of that row as text in the plan.

- Never `--enable all`, and never a group name: a group turns on more commands than the question names, and most groups hold a delete or remove command.
- Never `--enable` a `delete-*` or `remove-*` command: `permissions.md`, section 3, gives a yes to its own calls only.
- `config --list` gives `move-todo-task` and `apply-todo-ops` the effect `delete`. Use them only as section 6 says.
- Never `--disable` or `--reset` without the owner's words, except as that section says.
- In phase 1, change nothing: write the question in `questions.md`.

## 8. Mail moves: three levels

The owner approves rules, not each mail. Each proposed move gets one level:

| Level | When | What the run does |
|:---|:---|:---|
| 1, rule | The move matches a move rule of `folder-rules.md`. | One line in the clean-up question: the rule and its count. |
| 2, one yes | The run is sure (High certainty), and no rule matches. | One line in the clean-up question for each target folder. |
| 3, stays | The run is not sure. | The mail stays where it is. The plan shows the proposed folder beside it. No question. |

**Moves with no rule.** Each sure move with no rule is level 2. A move rule only saves a line in the clean-up question.

**A sure move.** The run picks the target folder by its role in `folder-rules.md`, never by its name. A move is sure when the thread matches one of the first three rows with High certainty:

| The thread | Target folder |
|:---|:---|
| The owner answered it, and it waits for a person. | The waiting-for-others role. Add its row in `memory/follow-ups.md`. |
| It is closed, or it is for information only (a newsletter, a notification, a thread that ended). | The archive role, with the one-sentence summary (`plan.md`, section 4). |
| The owner must act on it. | The own-action role. |
| The run is not sure. | No move (level 3). The plan shows the proposed folder. |

A folder with no role is never a target. When the owner has no folder for a role, skip that role. Say so one time in the clean-up section.

Until the write port exists, the one yes of the clean-up question also applies the level 1 moves.

**The clean-up question.** Ask it last in the run, after the batch. Take the counts from `cleanUp` of the plan: first the Inbox moves, then `otherMoves`. With no move, ask no question: the last line of the answer gives the counts.

Show counts, not lists: "12 mails to 3 folders", then one line for each target folder (the count and two example subjects), then the link to the plan file. The owner can take out a folder or single lines.

In phase 1, only write the clean-up question, as the last question of `questions.md`. When the move commands are off, the same yes holds the permission: "Yes, and allow mail moves" (section 7).

**A new rule and a correction:** `learn-loop.md`, section 5.

**Undo.** After the moves, the answer gives the run id and the words that undo it: "undo the moves".

**Fixed limits.** No rule can change these:

- Never a move to Deleted Items, Junk or Outbox.
- A mail with an open action moves only to a folder with a work role.
- One clean-up question for each run.

