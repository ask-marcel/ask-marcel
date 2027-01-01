# Writes other than mail drafts

Mail drafts go through `ask-marcel-office-write` (unsent). Each other write is in one of two groups:

- **The write batch** (section 1): the tasks, the calendar drafts and the mail moves. One question for all of them, last in the run.
- **The separate writes** (section 6): an attachment, a mail mark, a series and an assignment with a notice. They have a question of their own, with a dry run and a line for each. The yes of the batch never covers them.

Phase 1 does no write of these two groups.

## 1. The write batch

Never start a write of the batch with the write tool itself: the batch checks each item again right before its write.

1. **Input.** Each drafter writes `<run>/writes/<group>/ops.json` (section 4). The main run writes the tasks of the clean-up in `<run>/writes/clean-up/ops.json`. `plan` writes the moves in `<run>/moves.json`. `write plan` ignores a file in a different place, with no message.
2. **Plan.** After the last `plan` of the run: `<ask-marcel> write plan --collect <collect-file>`. It does a dry run of each line and changes nothing in Microsoft 365. It prints `batch` (the id), `table` (the file for the owner), `planned` and `refused`. Exit 3 = some lines are refused: give each reason with the question. With `planned: 0`, there is nothing to write: ask nothing, and tell the owner each refused line.
3. **One yes for the batch.** Check each change of the table. Then ask the question of section 8. The owner can take out lines. Only a yes to this question, for this `batch` id, permits step 4. An earlier answer, a yes for a different batch, or an answer to something else never does.
4. **Apply.** After that yes: `<ask-marcel> write apply --batch <id>`, or `<ask-marcel> write apply --batch <id> --without 3,7` without the lines that the owner took out. Never in phase 1.
   - Exit 3 = some lines are not done: tell the owner each line of `notDone` (`write-help.md`, section 2).
   - Exit 1 = it stopped: the message gives the cause (often a sign-in, or a command that is off). Correct it, then run the same command again: it continues with the open lines.
   - **Then make the plan again.** In `plan-text.json`, correct each text that still says "proposed", or the new date of a line that is not done. Then run `plan`. After an undo: `write-help.md`, section 3.
5. **Undo.** `<ask-marcel> write undo --batch <id> --lines 3,7` shows what comes back for these lines. Add `--apply` to do it, after the owner's yes. For the whole batch, `--all` in place of `--lines`. Exit 3 = a line did not come back: `write-help.md`, section 3.

**When your harness refuses a write**, do not try it another way. Tell the owner, and keep an open `action` item "Refused: <write>" until the write is done or the owner says no. Put it in the next run: a mail move in `cleanUp`, a separate write in the question of section 6, a mail draft again at step 9, any other write in `ops.json`. Ask no other question for it.

## 2. What the run can write

| Write | Through | Rules |
|:---|:---|:---|
| Mail move | The batch | From `cleanUp` of the plan, in three levels (section 8). `write apply` keeps a thread with a newer mail where it is. A moved message gets a new id. |
| Mark unread | Separate (section 6) | Only on the owner's ask. |
| To Do task | The batch | Add, new date, close (with evidence), move. A delete: `permissions.md`. A merge in the owner's own lists closes the duplicate. Each task has a date. |
| Planner task | The batch. An assignment of another person: separate (section 6) | Add, new date, close. **No merge and no close of a duplicate in a shared plan**: other people see it. Give it a new date. Assigning another person can send a notice: get the owner's yes for each assignee. The dry run refuses a person who is not a member of the plan (`planner_assignee_not_in_plan`): tell the owner, and assign nobody. |
| Calendar draft | The batch. A series: separate (section 6) | The prep block before each meeting and the actions block after it. A draft event with NO attendees and the subject prefix `[DRAFT] `. No names of attendees in the body: they go in the plan row. The owner sends the invite. Update only the drafts that these commands made. A series (`--repeat`) only on the owner's ask. To delete an old calendar draft, ask the owner (`permissions.md`): its undo does not bring back its files, the format of its body, or the changes of single dates of a series. |
| Attachment on a draft | Separate (section 6) | Only on an unsent mail draft or a calendar draft of this tool, only files that the owner named or confirmed (never on a block of a private event). To remove a file: `permissions.md`, section 6. |

## 3. What the run never does

- Send or forward a mail. No command can do it.
- Post in Teams.
- Send an invitation, or add attendees to an event.
- Call Microsoft Graph directly, or read the token cache.
- Use the retired guarded scripts, or edit the deny rules of the settings. If a command needs a change, tell the owner.
- Type a password, or weaken a safety rule of the package.

A yes of the owner does not change this list. A delete or a remove needs the owner's yes for each item (`permissions.md`).

## 4. Files

- Write the input files (`ops.json`, body files) in `<run>/writes/<group>/`, with a file tool (on Windows PowerShell 5.1, `Set-Content` damages non-ASCII text).
- `ops.json` has the lists `todo`, `calendar` and `planner` (the form of `calendar`). The owner reads each `why`. One wrong entry refuses the file.

```json
{
  "todo": [{ "why": "You promised it on Monday", "op": { "op": "add", "list": "Tasks", "title": "Send the offer", "due": "2026-12-18" } }],
  "calendar": [{ "why": "Prep for the review", "command": "create-calendar-draft", "options": { "subject": "[DRAFT] Prep: review", "start": "2026-12-17T09:00", "end": "2026-12-17T09:30" } }]
}
```

- `op`: an `add`, `update` or `move` of `apply-todo-ops`. `command`: `create-planner-task`, `update-planner-task`, `update-planner-task-details`, `create-calendar-draft` or `update-calendar-draft`. `options`: the options of the command with no `--`, each value as a text. `ask-marcel-office-write docs <command>` gives them. Never use the option `planned-attendees`.
- The moves come only from `cleanUp`: never match a thread by its subject.

## 5. Write log

`changes` drops each change that `<workspace>/.marcel/writes.jsonl` names. `write apply` and `write undo` add their own lines. The main run adds one line by hand for each other write, right after it: a mail draft created or updated (from the drafts files of the helper agents: `key` is the `internetMessageId`), and each write of section 6. If the digest still shows a write of this package, drop it by hand.

One JSON object, for example `{"at":"2026-11-30T09:15:00Z","kind":"mail-moved","key":"<id@example.com>","folder":"Archive"}`. `at` is the time of the write in UTC. `kind`: for example `draft-created`, `mail-moved`. `key` is the `internet_message_id` of a mail or a draft. `id`: of a task, event or draft, from the answer of the write. A task or event that changed again more than 5 minutes later is news. A Planner card says no time: the digest marks its line, so compare the card with what the run wrote. Only a line with `at` after the cursor counts.

## 6. The separate writes

Only the main run does them, at step 11 before the batch or when the owner asks for one, and never in phase 1. The reports of the drafters name them ("Attach", a series, a notice): phase 1 keeps them in `<pending-file>`. Ask one question for all that wait, with one line for each write. The owner can take out lines. A separate write cannot use an item that the batch of this run makes (a file on a new prep block): propose it in the next run.

Start `ask-marcel-office-write` with its `command` array from `paths` (`INSTRUCTIONS.md`, "Paths and commands"), with an argument array and `--output json`, never as one shell string. For each write: run it with `--dry-run`, get the owner's yes for its line, run it with no `--dry-run`, and give the owner the `runId`. `undo <runId>` shows its undo, then `undo <runId> --apply` does it (look at `status`).

- Mark unread: `mark-mail-message --ids-file <file> --read false`.
- Attachments: `add-mail-draft-attachment --message-id <draftId> --file <file>`, or `add-calendar-draft-attachment --event-id <eventId> --file <file>`, one call for each file.
- An assignment of a Planner task to another person: `update-planner-task` with `--notify-others true`.
- A series of calendar drafts: `create-calendar-draft --repeat` (`docs create-calendar-draft`).
- A command whose name starts with `delete-` or `remove-`: only as `permissions.md` says.

## 7. A command that is off

`write-help.md`, section 1. The question of the batch, or of the separate write, also holds this permission ("Yes, and allow mail moves"): never ask a second question for it.

## 8. Mail moves: three levels

Each proposed move gets one level:

| Level | When | What the run does |
|:---|:---|:---|
| 1, rule | The move matches a move rule of `folder-rules.md`. | One line in the question: the rule and its count. |
| 2, one yes | The run is sure (High certainty), and no rule matches. | One line in the question for each target folder. |
| 3, stays | The run is not sure. | The mail stays where it is. The plan shows the proposed folder beside it. No question. |

**Moves with no rule.** A sure move needs no rule: a rule only saves a line in the question.

**A sure move.** The run picks the target folder by its role in `folder-rules.md`, never by its name. A move is sure when the thread matches a row with High certainty. If not, it is level 3:

| The thread | Target folder |
|:---|:---|
| The owner answered it, and it waits for a person. | The waiting-for-others role. Add its row in `memory/follow-ups.md`. |
| It is closed, or it is for information only (a newsletter, a notification, a thread that ended). | The archive role, with the one-sentence summary (`plan.md`, section 4). |
| The owner must act on it. | The own-action role. |

A folder with no role is never a target. With no folder for a role, skip it, and say so one time in the clean-up section.

**The question.** Ask one question for the full batch, last in the run. With nothing to write, ask none: the last line of the answer gives the counts of `cleanUp`.

Show counts, not lists: "3 tasks, 2 calendar drafts, 12 mails to 3 folders", then one line for each target folder (the count and two example subjects), then the link to `table`. The owner can take out a folder or single lines.

Phase 1 does not ask it, and does not write it in `questions.md`: phase 2 asks it at step 11.

**A new rule and a correction:** `learn-loop.md`, section 5.

**Undo.** After `write apply`, the answer gives the id of the batch and the words that undo a part of it: "undo the moves". For these words, give `--lines` the numbers of the mail moves in `table`: never `--all`, because the tasks and the calendar drafts go too.

**Fixed limits.** No rule can change these:

- Never a move to Deleted Items, Junk or Outbox.
- A mail with an open action moves only to a folder with a work role.
- One question for the batch in a run, phases 1 and 2 together. Only a write that the owner asks for after it (for example "I sent it") gets a new `write plan` and a new question. That plan also lists the finished lines: take them out with `--without`.

