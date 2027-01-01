# The plan commands

The code writes the plan file. Never edit it, except the section "Your notes" of the owner. The judgment rules of the plan are in `plan.md`.

1. Write `<run>/items-input.json`, and run `items --input <run>/items-input.json`. One bad operation, or one field that the table does not have, refuses the whole file (exit 1), and nothing changes: correct it and run it again.
2. Write `<run>/plan-text.json`.
3. Run `plan --collect <collect-file> --text <run>/plan-text.json`. Then read the plan file.

- One file for each week: `<workspace>/ask-marcel-plan-<first day>.md`. `plan` keeps a copy of the old file in `<run>/plan-before.md`. At a new week, it adds a "Next week:" line to the old file. It takes the owner's notes to the new file. Never write or edit an `action-plan-*.md` file: another tool can own it.
- The code makes the header, the counts, the meeting rows, the tables of the items and "Later this week". Do not type them.
- `plan` shows each time in one zone: the "Time zone:" line of `profile.md` (an IANA name), else the zone of the store, else this computer. Never convert a time yourself.
- Write that line with an IANA name: `- Time zone: Asia/Singapore (owner, <date>)`. A Windows name ("China Standard Time") or "UTC+8" gives no zone: the header quotes it, and `plan` uses the zone of the store.
- When the header quotes the line, or the profile has no such line, correct the profile in this run: take `tenantTimeZone` of `my-quick-context`, as an IANA name. If it gives none, ask the owner one time, and recommend the zone of the computer. The next `collect` gives the zone to the store.

**The items file.** The open work of the owner, with numbers that never change:

```json
{ "operations": [
  { "op": "add", "kind": "action", "title": "Reply on the offer", "due": "2026-12-08",
    "keys": { "thread": "<conversationId>" }, "links": { "draft": "<webLink>", "context": "<path>" } },
  { "op": "add", "kind": "waiting", "title": "The signed contract", "who": "<name>", "due": "2026-12-11",
    "keys": { "message": "<internetMessageId>" } },
  { "op": "update", "id": 3, "due": "2026-12-12" },
  { "op": "close", "id": 1, "state": "done", "by": "mail", "why": "sent at 09:12" }
] }
```

| Field | Rule |
|:---|:---|
| `kind` | `action` and `task` (the owner does it), `decision` (the owner chooses), `waiting` (another person does it). An `update` changes it and keeps the rest: only for open items, not when an open or `no-answer` item of that kind has the same key. |
| `title` | The text of the plan row. |
| `due` | `YYYY-MM-DD` or null. For `waiting`, the chase day. For `decision`, the day the answer is needed. |
| `deadline` | The last day that still helps, when a source names one, also for a decision or when over. `YYYY-MM-DD` or null. |
| `who`, `why` | A text. `who` can be null. |
| `keys` | The ids of the data: `thread`, `message`, `draft`, `task`, `event`, `chat` (the chat id), `chatMessage` (the `message_id` in the chat day note), `recording` (the id that its source gives). Give each key that you have. |
| `links` | `draft` (the `webLink`) and `context` (the path of the context file). |
| `id` | Only for `update` and `close`, and for an `add` of an id of an older plan file. |
| `state` | For `close`: `done`, `no-answer` (the owner deleted the draft) or `dropped`. |
| `by` | For `done`, always: `mail` (the owner replied by mail), `chat` (a chat message of the owner) or `other` (a closed task, a delivery, the owner's word). `chat` and `other` need `why`. |
| `sent` | Only with `by: "mail"`: the `internetMessageId` of the sent mail, when the answer is not in the thread of the item, or when the item has no mail key. |

- Use `add` for each new item. With one same key as an open or `no-answer` item of its kind, it changes that item (`updated` or `reopened`). `chat` and `recording` do not count for this. A `task` that is `waiting` already gives `already-waiting`: its text and date stay. Tell the owner `taskDue` (an earlier date), `deadlineWas` (replaced by an earlier one) and `laterDeadline` (not taken).
- **`by: "mail"` needs a proof.** The store must have a sent mail of the owner in the thread of the item, after the ask. Without one, `items` refuses the file: the reply is still a draft, or it is newer than the last collect. For a newer mail, run `collect` and `changes` again, then close the item. Never write `other` to pass this check: with no sent mail, the item stays open.
- A deleted draft: `close` with `no-answer`. A newer received mail in the thread opens it again: `add` with the same `thread` key.
- Also give each open row of `memory/follow-ups.md` as a `waiting` item, with the `thread` or `message` key of the row.
- An `add` with no key, or with only `chat` or `recording`, always makes a new item. For such a row, read `<run>/items-open.json` first. When an open item has it, use `update` with its id.

**The text file.** Your part of the plan:

```json
{ "summary": "One or two sentences for today.",
  "doneSinceLastPlan": ["one fact"],
  "needToKnow": ["**Deadline** the offer is due on Thursday"],
  "learned": ["a new rule and its cause"],
  "fyi": ["<topic> — <owner>"],
  "rows": [{ "start": "2026-12-08T07:30:00Z", "end": "2026-12-08T08:00:00Z", "type": "**Prep** <meeting>", "text": "what to read" }],
  "meetingNotes": { "<event_id>": "organizer, what to bring" },
  "sections": [{ "title": "Week ahead", "body": "<Markdown>", "plugin": "week-ahead" }],
  "cleanUp": {
    "moves": [{ "thread": "<note>", "folder": "Waiting", "rule": null, "summary": "The supplier must send the contract." }],
    "stay": [{ "reason": "not sure: customer threads", "threads": ["<note>", "<note>"] }],
    "otherMoves": [{ "thread": "<note>", "from": "To do", "folder": "Archive 2026", "rule": null, "summary": "The offer is signed." }] },
  "firstPage": {
    "now": [{ "id": 12, "text": "Send the offer before 17:00" }],
    "decide": [{ "id": 31, "text": "Accept 5 % less for two years?", "advice": "Yes: the margin holds" }],
    "notes": [{ "id": 46, "text": "Ask for a quote for the chairs" }],
    "team": [{ "who": "<name>", "chat": "<chat id>", "ids": [51, 52], "text": "Test report, date of the training" }] },
  "noAccessNew": 0 }
```

| Field | Rule |
|:---|:---|
| `needToKnow` | One bullet for each fact that the owner must know today: deadlines, decisions taken, the state of big topics, risks, people changes. Bold lead words. |
| `learned` | Each new rule and its cause (`learn-loop.md`). The owner can refuse a rule here. |
| `rows` | Only your blocks: prep, follow-up, focus. Times in UTC (`Z`) or with an offset. `end` can be null. Never a meeting row: the meetings come from the agenda. `eventId`: `plan.md`, section 1. A block of a later day of this week goes to "Later this week". `plan` refuses a day before today or after Sunday: make an item with a `due`. |
| `meetingNotes` | A short note for a meeting, by the `event_id` of `Calendar/_agenda.jsonl`. |
| `sections` | One section for each free part: the clean-up (`plan.md`, section 4), the operations alerts (`plan.md`, section 6), the folder tables, the calendar drafts, the section of a plugin. With `plugin` (its name), the first page says that the annex has it. |
| `cleanUp` | The threads of the mail clean-up (`plan.md`, section 4). `thread` is the `note` of the thread in `inboxFile`, or in the message index of the store. `moves`: one entry for each thread that moves out of the Inbox (`folder`: the name in `folder-rules.md`. `rule`: the move rule that it matches, or null. `summary`: one sentence). `stay`: one entry for each reason, with its `threads`. `otherMoves`: the moves out of the other folders, with `from`. |
| `firstPage` | The rows of the first page (below). Give it in each plan. |
| `noAccessNew` | The new files with no access (`access.md`), or null. |

**The first page.** `plan` puts one page of 700 words at most before a long plan. Choose its rows in `firstPage`. Each item has one row. Write what the owner does, not the history. Each row of `decide` has an `advice`: what you recommend and why, or what the owner must know first. Never shorten away a deadline, a "Check before the send", or "attachment not read". `plan` adds the date of a row that is not due today: do not type it. The page counts the rest.

The first line that fits gives the place of an item:

1. A `decision` item: `decide`, and never another place.
2. The next step is only a Teams text or a chase: `team`. One row for each chat, with all its `ids`, also those with a text of their own.
3. A note-to-self that is not urgent: `notes`, the only rows that can be for a later day.
4. All else: `now`.

- The most urgent on top: first each deadline of today or tomorrow, also one only in the title. Then what is due today or tomorrow, a customer who waits, and a risk, also with no date. Then what is late. On a Friday, Monday is tomorrow. Each `decision` that is due, and each item to do today or tomorrow, must have a row while `decide` and `now` have room.
- At most 7 rows in `now`, 10 in `decide`, 5 in `notes`, 7 in `team`. At most 25 words in a row, and 35 in `decide` with the advice.
- Take each `id` from `items` or `items-open.json`.

A missing field is empty. Leave out an unknown `chat`, never null. One wrong field refuses the file.

Never write a count or a message id: `plan` takes both from the store, and writes `<run>/moves.json`.

`plan` refuses a wrong `cleanUp` (exit 1, no file changes):

- A thread of `inboxFile` is not in `moves` and not in `stay`, or it is there two times.
- A thread of `moves` or `stay` is not in `inboxFile`.
- A thread has no message in its source folder now, or a message with no id. If the owner moved the thread, put it in `stay` with that reason.
- A `stay` group has no reason, or the reason "no move rules (yet)".
- A target of `moves` or `otherMoves` is not a folder of `folder-rules.md`, it is the Inbox, or it has no role.
- The `from` of an `otherMoves` entry is the Inbox. Put the thread in `moves`, or let it stay in `stay`.

**A refusal of `plan` never ends in a run with no plan.** The message names what to correct, and you need no owner for it, also in phase 1. For a block of another day: correct its time, or take it out of `rows` and add an item with a `due`. When `plan` refuses the text three times, take the field that it names (`rows`, `cleanUp` or `firstPage`) out of the text file, say so in `needToKnow`, and run `plan` again. With no `firstPage`, `plan` chooses the rows by date. If there is still no plan, do not run `done`, and write no `<pending-file>`: the next run then does all of it.

`plan` prints `cleanUp` (`ok`, `missing`, `not checked: <why>`, or `none: the copy has no mail`: then there is nothing to sort, and `plan` leaves out each move) and `inboxThreads`.

`plan` prints `firstPage` (`chosen` or `by date`) only when the file starts with the page.

`plan` prints `leftOut` when the old week file had a section that the new one does not have. Read it in `<run>/plan-before.md`, or in the file of `previous` at the first plan of a week. If the owner wrote it, put it back as an entry of `sections`, run `plan` again, and tell the owner that each run keeps "Your notes".

`plan` prints `slowPlugins` when the plugins took 5 minutes or more: their time, and the slowest one. Say it in the short answer.
