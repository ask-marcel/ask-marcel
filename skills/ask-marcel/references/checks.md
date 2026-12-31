# Checks: look for mistakes in all that you read

The run looks for mistakes in each item that it reads. A mistake that the run finds early keeps the owner from a wrong answer. This file gives the method.

## 1. When

Check each item that you read in full: a thread, an attachment, a document, a chat day, a task, an event, a search hit, a plugin output.

## 2. What to look for

| Kind | Look for |
|:---|:---|
| Numbers | Sums and totals. A rate times a quantity. Percentages, units and currencies. A figure that is different in two places. |
| Dates and times | A weekday that does not agree with its date. A deadline in the past. An order of events that is not possible. Time zones. A period that does not agree with the name of the document. |
| Agreement | The mail text against its attachment. One attachment against a different one. This period against the period before. The persons and the recipients against the subject. The question against the answer. |
| Logic | A conclusion that does not follow. A missing step. Two conditions that cannot both be true. A request to the wrong person. |
| Completeness | An attachment that the text names and that is not there. A question with no answer. A missing page or sheet. |
| Memory | A disagreement with `memory/decisions.md`, `memory/follow-ups.md`, `memory/key-dates.md`, or an earlier mail of the same thread. |

Do the calculation yourself: add the lines, multiply the rate by the quantity, count the days. Do not trust a total only because the document gives it.

## 3. A finding

A finding is a mistake or a doubt that you found, with its evidence. Each finding has five parts:

1. What is wrong.
2. Where: the source and the place (line, cell, slide, message).
3. The evidence: the two values that do not agree, or the calculation.
4. The certainty: High, Medium or Low, as in `agents/researcher.md`.
5. What it changes for the owner.

Write no finding with no evidence. When you find no mistake, write what you checked. For example: "Totals and day counts checked: they agree." Then "no finding" is a result, not a missing check.

## 4. Where a finding goes

- The context file of the thread (`drafts.md`, section 2) has a section for the findings. Its short title is in the primary language of the owner, for example "Mistakes and doubts found". It holds each finding, or the line that says what was checked.
- The plan row of the item names each High finding.
- A High finding that changes the answer can go into the draft text. Write it as a point or a question to the sender, in the owner's voice.
- A Medium or Low finding stays in the context file, never in the mail text ("Facts need a source", `INSTRUCTIONS.md`).

## 5. Who checks

| Who | What it checks |
|:---|:---|
| Triage | Each item that it opens in full. It writes a High finding in the row of the item. |
| Researcher | Each thread, hit and document that it reads in full. It writes the findings in the field "Findings" of its result file. |
| Document reader | Each document of a full read: the totals and the key figures against each other, against the mail and against the other attachments. |
| Drafter | The context file has the findings section, or the line that says what was checked. If not, the item goes back to research. |

## 6. A refresh

A refresh ("update the plan") comes after a full run of the same day. Do these steps of `INSTRUCTIONS.md`, in this order:

1. Steps 1 to 3. When the last complete update is less than 2.5 hours old, `collect` asks only for mail, calendar, chats and tasks, and the plan says from when the rest is. When the owner wants everything new ("update everything first"), run `collect` with `--complete`. When nothing is new, stop there, as step 3 says. Do not do path 2 of step 4: the next full run does it. A correction of the owner is still a rule at once (path 1).
2. Step 5, on the new changes only.
3. Step 6, only for a new action or decision row that needs it ("What to read for a new row", below). Step 7 for each new decision.
4. Step 8: sort the Inbox only, and handle `noAccessFile` as in a full run. The next run does not get these files again.
5. Each open draft of the plan: read its thread and the draft again. It is still valid, it needs an update, or it is overtaken (mark it "OLD DRAFT – DELETE"). Sent or deleted by the owner (`drafts.md`, section 4): close its item with `done` or `no-answer`. Keep the words that the owner changed in it.
6. Step 9, only for the new items and the drafts to update.
7. Step 10. `items` gets the new facts only: the open items stay. The text file must be complete, because `plan` leaves out each field that is missing: start from `plan-text.json` of the newest earlier run folder that has one, also for the first version in step 5, remove what is over, and add the new facts. Choose the rows of `firstPage` again. Write `cleanUp` again from the new `inboxFile`. `plan` writes the same week file again.
8. Step 11: `snapshot` when the refresh wrote or changed a draft, `done` with the receipt, `tidy`, and a short answer with only what changed. Then items 6 and 7 of step 11: the separate writes, and the one question of the batch, only when there is something new to write or to move. The `paths` at the end of item 7 comes always. Never propose again a line that the owner took out today (state `left-out` in `<workspace>/.marcel/writes/<id>.json`), or a write that he refused today: such a mail move is level 3 in `cleanUp` (`writes.md`, section 8). After a no to the whole batch, write it in `memory/decisions.md` with the `batch` id: its lines stay `planned` in that file, so a new session cannot see the no there.

### What to read for a new row

The triage of a refresh stays light: it sorts from the change rows and the previews, and it opens no attachment. For each new action or decision row of a refresh, do these steps:

1. Read the full thread file in the store. It is local: no network call.
2. Read an attachment when the mail asks the owner to review, approve or sign. Also read it when the body refers to it for the facts.
3. When the thread has an attachment that you did not read, write "attachment not read" in the plan row. This rule is for a refresh only.

- First read the context file of the thread (`drafts.md`, section 2). Do not read again an attachment that it holds.
- Write what you read in the context file as a dated entry. A later run does not read it again.
- Check each item that you read in full (sections 2 to 4).
- A file with no access: `access.md`.
- Who reads: the main run, for one or two rows. For more rows, start one researcher (`agents/researcher.md`, fast model) with these rows as its batch, with the next number that is free. Read its files as step 6 of `INSTRUCTIONS.md` says.

## 7. A new day with nothing new

`changes` gives `dueItems` when nothing is new, but the last plan is of an earlier day, and these open items are late or due by the next working day. That plan is old, so make the one of today. This is no news: never say that something changed or came in.

1. Skip steps 4 to 9 of `INSTRUCTIONS.md`: no triage, no research and no new draft. But when item 3 of step 3 names one more reason to go on (a sign-in, a line in "Your notes", a live chat, a plugin of `alwaysDue`), do what that reason needs. In phase 1, write each open `decision` item to `questions.md` all the same (step 7).
2. Step 10. `items` closes and adds nothing by itself. Start from `plan-text.json` of the newest earlier run folder that has one. Its words are of an earlier day. Write `summary` new, from the open items. Take out `doneSinceLastPlan`, each row of an earlier day, and in each other field (`needToKnow`, `learned`, `fyi`, `meetingNotes`, `sections`) all that is not true today: what is over, what the owner heard already, a look into the live mail, a mail that was not in the copy, the word "new". Write each sentence new that says "today", "tomorrow" or the name of a day, best with the date. `plan` refuses such a sentence of the earlier plan one time, and names it: correct it, or leave it when it is still true. Then `plan` takes the text and gives what is left in `oldWords`. It does not check the section of a plugin: its plugin writes it again. Keep `cleanUp`, without the moves that are done: a thread that is not in `inboxFile` any more goes out of `moves` and `stay`. Choose the rows of `firstPage` again: the items of `dueItems` first.
3. Step 11, with the receipt: a plugin that writes a part of each daily plan is due.
4. The short answer: "Nothing new since <time>. Due today or late:" and the items of the section "A new day" of the digest, each with its day: ten at most, then how many more there are, and the link to the plan. In phase 1, the closing message says the same and asks nothing.

This comes one time a day: after a whole plan, the next run of the same day with nothing new stops at step 3.

**The digest says that the open work cannot be read.** `plan` cannot work then, and `done` refuses. Tell the owner this and the reason, in phase 1 in the closing message, and stop: no plan, no `done`, no `<pending-file>`. The run stays open, nothing is lost, and each later run looks again and says it again until the file can be read. Never write or delete `items.json` yourself. If he has a backup, it can bring the open work back, and what is newer than the backup then stands only in the archive folder: `references/backup.md`, only after his yes.
