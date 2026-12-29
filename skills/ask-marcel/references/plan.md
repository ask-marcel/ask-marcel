# The plan: judgment rules and layout

A script with a test will check the rules marked **(code, planned)**. Until the script exists, the run obeys them by hand.

## 1. What is an action of the owner

Give each item one state:

| State | When |
|:---|:---|
| **Action** | A decision, a reply, a deliverable or a promise of the owner that is not done. |
| **Decision** | A choice that commits the owner (`decisions.md`). Ask it. Do not choose. |
| **Waiting** | The owner asked, by mail or in a Teams chat; another person must deliver. Give who, what and a chase date. Its row in `memory/follow-ups.md` is the truth. |
| **Done** | Sent Items has the owner's reply after the ask, or a later message of the owner (chat or mail) says that it is done. |
| **FYI** | The owner's team owns it, or the owner is only in Cc with no ask. |
| **No answer wanted** | The owner deleted the draft for this message (`learn-loop.md`). |

Each state is an item (`plan-commands.md`): Action is `action` or `task`, Decision is `decision`, Waiting is `waiting`. Done and No answer wanted close the item (`done`, `no-answer`). FYI goes in `fyi`.

Rules:

- **Before an action row, read the owner's last messages on the topic.** A promise that the owner made in a chat can already be done.
- **A team-owned item is FYI**, unless a person asks the owner to act or escalates to the owner. Never "urgent" for the owner.
- **A draft never counts as sent.** Only Sent Items proves a send. `items` checks it for each close with `by: "mail"` (`plan-commands.md`).
- **An ask that the owner sent in a Teams chat gets the same follow-up as an ask by mail.** In each run, read the owner's own chat messages that the digest of `changes` gives (with live chats: after `since`). An ask to a person, with no later answer in the chat, gives two things: a `waiting` item with the `chat` and `chatMessage` keys, and a row in `memory/follow-ups.md`. The message id of the row is the id of the chat message. The chase date is the date that the ask gives. With no date, propose one: 2 working days after the ask. A thank-you, a question with its answer in the chat, or an ask to nobody by name is not an ask to follow (in the owner's own chat, it is a note-to-self). The chase is a Teams text for the owner to post (`teams-texts.md`). Never post it.
- **A calendar event with the name of a person as title is a meeting with that person**, not a focus block. It gets a prep row and a follow-up row.
- **A note-to-self is a task or context.** It is one of three things: a mail that the owner sent to the owner only, a message of the owner in a chat with no other member, or a new line in "Your notes" of the plan file (a line that `.marcel/notes-seen.md` does not have: only the runs with a triage write that file, `INSTRUCTIONS.md`, step 5). A mail of another person is never a note-to-self. A note that asks for an action ("ask X", "check Y") is a dated task and stays in each new plan until the owner says that it is done. A note or a screenshot that only gives context feeds "Need to know" and the prep rows. Read the notes-to-self (and their images) first at each run: a note with "urgent" or "top priority" goes on top of the plan and gets the first slots of the day.
- **Each meeting gets a prep row before it and a follow-up row after it**, in the timeline. No separate follow-up table. When the calendar has no block for them, propose a prep block and an actions block in a free slot, as calendar drafts in the write batch (`writes.md`). An event marked private, personal or confidential is prepared and named in the plan as any other. Only its blocks in the calendar say "Preparation" and nothing more. When a block of `rows` is a `[DRAFT]` that is in the calendar already, take the `start`, `end` and `event_id` of that event in `Calendar/_agenda.jsonl`, and give the id as `eventId` in the row: else the plan shows both. Not sure that it is the same block? Give no `eventId`. For a past meeting, read the transcript plugin first, when there is one: the follow-up row says what the owner owes (mail to whom, which points). Never write "not recorded" before you read it.
- **A refresh: "attachment not read".** Write it in the title of a new item when the run did not read its attachment (`checks.md`, section 6).
- **No second chase with no new fact.** A chase needs a new figure, a new ticket or a new risk. Without it, the item stays `waiting`.
- **No secret in the plan.** Never copy a password, a token or a connection string from a chat or a mail into the plan. Write "the password in the chat of <date>".
- **A source that the owner does not share stays out.** When the owner says that a transcript will not come, say one time that the source is not readable. Do not add "ask for the transcript" to the plan.
- **Every task and every chase has a date (code, planned).** When no date is fixed, propose one and mark it as a proposal.
- **Each item has a number** (`#<id>`) from `items`. Use it in each answer and each question to the owner. Never make a number yourself.
- **Every thread in a folder with a work role has a row (code, planned).** The roles are in `memory/folder-rules.md` (`folder-roles.md`). Each thread gets a dated action (do on, chase on, read by) or an Archive verdict with evidence.
- **Fill the day:** first the fixed slots of the calendar, then the actions by priority: deadline today, customer escalation, the owner's promises, the rest.

## 2. The plan commands

The code writes the plan file from data (`plan-commands.md`). Never edit the plan file, except the section "Your notes" of the owner.

## 3. Layout of the free text

- **Tables when the data has columns, bullets for lists, no paragraphs.** One fact for each bullet.
- **Links at the place of use**, relative Markdown links: the alerts row links the alerts file, the clean-up heading links the clean-up file. No list of files at the start.
- **A draft item** has the links `draft` and `context`. Its title ends with "Check before the send: ..." (open points, files to attach, "optional").
- **The folder tables:** one section for each folder with a work role (for example "Id | Date | Mail | Action | Where" for own action, "Id | Read by | Mail | Why" for to read). The folder with the waiting-for-others role has no table: its threads are `waiting` items.
- **Calendar drafts:** one section, Date | Time | Block | Meeting | People to invite (a proposed meeting only) | state.

## 4. Clean-up section (each run with a plan)

- **Drafts:** one row for each draft with one state: `✅ SENT hh:mm`, `🗑 DELETED by you`, or the verdict SEND / CHECK (what) / HOLD / OLD DRAFT – DELETE. A deleted row stays for the day.
- **Threads you answered:** for each mail in Sent Items since the last run, the thread and its target folder (waiting-for-others role: who and what, and a row in `follow-ups.md`. Archive role: closed).
- **To Do and Planner:** each open task: close (evidence) / new date / keep / merge. The description, checklist words and links of a Planner card can be up to one day old in the store: when one of them decides, run `get-planner-task-details --planner-task-id <id>`. `list-plan-tasks` does not give them. A task with no date gets a proposed date. Give the task id and the list or plan id.
- **Waiting items:** compare the folder with the waiting-for-others role with `memory/follow-ups.md`. Propose a move for each thread that does not agree with the file. The file wins.
- **Mail:** each thread in each folder except the folders with the archive or reference role → its folder now, by the folder roles, with a short reason. **Each Archive proposal has a one-sentence summary** (what it says and how it ended). Sent mails too, with "answered? yes / no (since when)".
- **Bounces:** non-delivery reports of the owner's mails go on top of "Need to know" ("send again").
- **Files:** `<run>/moves.json` and `<run>/writes/clean-up/ops.json` are the input of the write batch. `plan` writes `moves.json` from `cleanUp`: for each move its thread, source folder, target, rule, summary, and the ids of its messages. Never write or edit it by hand. The main run writes the tasks in `ops.json` (`writes.md`, section 4). The free text goes in `cleanup-<date>.md`.
- **Control:** each thread goes in `cleanUp`. `plan` checks the threads and calculates the counts (`plan-commands.md`).

## 5. After a send

When the owner says that a mail is sent, check Sent Items first. If the send is after the last collect, run `collect` and `changes` again: `items` proves the send from the store. Then, at once:

1. Plan: `close` the item with `done`, `by: "mail"` and the send time in `why`. Update `needToKnow` and `doneSinceLastPlan`, and run `plan` again (`plan-commands.md`).
2. Follow: first a row in `memory/follow-ups.md` with the message id and a chase date. Then, if the owner has a folder with the waiting-for-others role, a move of the thread to it in `cleanUp`.
3. Tasks: one dated task for each promise in the mail ("I will come back with ...") in `ops.json` (`writes.md`, section 4).

## 6. Operations alerts

The operations plugins (ticket dumps, commits, monitoring, cloud inventory, dashboards) give alerts. Each plugin file says what an alert is for its source. With no operations plugin, skip this section.

- Compare the newest output of the plugin with the output that the last plan used.
- Write the alerts to `<workspace>/ops-alerts-<date>.md`: Area | Alert | Severity | Evidence | Owner | Owner's action? (yes / no) | Proposed action. Add a section "Verified facts": each fact that an agent checked in the source before it went into a draft.
- **A team-owned operational item is FYI**, not an action of the owner. Mark "Owner's action? yes" only for: a top-priority task closed but not done, a security task that slips, a risky revert, a bypass of the release gate, an account of a person who left, a cost or an expiry that needs the owner's decision.
- The top alerts go into "Need to know". Each alert with "yes" gets a draft to the owner of the area (`drafts.md`, section 5), after a drafter verified each fact, and only when it has a new fact. Else it is a `waiting` item.
- When a verified fact was wrong, put a correction note on top of the alerts file.

## 7. Before the last write

Read the Inbox, Sent Items, the drafts and the plugin outputs one more time. Use the newest data in the plan and in the drafts.
