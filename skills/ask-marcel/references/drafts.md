# Drafts: rules, layout and the mail style method

A script will check the rules marked **(code, planned)**. Until then, the drafter checks them after each write.

## 1. The mail style method

The voice of the owner is personal. It lives in `memory/mail-style.md` (10 KB at most, with examples). This file gives only the method.

1. Read `memory/mail-style.md` before the first draft of a run. Apply each pattern. If it has no pattern, seed it first (`learn-loop.md`, section 8).
2. Read `memory/profile.md` for the languages and the settings (for example the tense of future actions), and `memory/feedback.md` for the person and customer rules.
3. When a pattern and a rule of this file do not agree, the pattern wins.
4. The learn loop (`learn-loop.md`) adds and merges the patterns. A drafter never edits `mail-style.md`.

## 2. Layout of a mail draft

A draft has two parts, in this order:

1. **The mail text** in the owner's voice. No context in the body: it goes to the context file.
2. **The signature**: the HTML of `ask-marcel-office-read get-mail-signature`, pasted as it is. Never type the signature again. After each write, read the body back and check that the signature is there one time.

### Context file

- One Markdown file for each mail thread, in `<workspace>/.marcel/context/`. Get its path with `<ask-marcel> context-file --thread <conversationId> --workspace <workspace>`: it prints `path` and `exists`. When `exists` is true, read the file. Make the folder and write the file at `path` yourself.
- Header: the subject, the `conversationId` and the id of each draft.
- Sections, in this order:
  - **Situation**: the history of the thread, 3 to 8 bullets, with dates and the time zone.
  - **People**: role and company of each person who matters, one line each.
  - **Related facts**: decisions, other threads, tickets, deadlines, the files to attach, and the result of the full read of each attachment. Mark each fact that is not certain. A fact that the search did not find: "not found after <n> live rounds". Never "not in the store".
  - **Mistakes and doubts found** (a short title in the primary language): each finding, or what was checked (`checks.md`).
  - **What they ask from you / open points**: the exact ask, and what the owner must check before the send. The plan row gives them as "Check before the send: ...". A position in the text comes from the owner: "Your decision (<date>): ...".
  - **Draft status**: "New draft, <date>" or "Draft updated <date>: <what changed>" or "Draft kept: only context added".
  - **Sources**: files, chats, plugin outputs, and each mail with its subject, date and key (`internet_message_id`, for `ask-marcel-office-sync get "<key>"` after a prune).
- Write it in the primary language of `memory/profile.md`.
- **Read it first.** Before any research or draft on a thread, read its file. Research only what is missing or stale. Add a dated entry: do not write the history again.
- `tidy` deletes a file 90 days after its last change.
- **An old box.** When a draft of an older run has a context block on top, move it to the context file at the next update. Keep the owner's words.

### HTML (code, planned: layout check)

- One font for the body: the line "Font: <family> <size>pt" of `memory/profile.md`. Each element carries it as an inline style (`font-family:<family>; font-size:<size>pt`): each paragraph, each list item (`li`, not only `ul` or `ol`), each table cell, the greeting and the sign-off. A style on the parent only is not enough. The quoted thread and the signature HTML stay as they are.
- A correction of the owner ("everything in <font>") replaces the "Font" line of `profile.md` at once (learn path 1).
- Paragraphs `<p style="margin:0cm; font-family:<family>; font-size:<size>pt">...</p>`, with `<div><br></div>` as the blank line.
- Lists are real `<ul><li>` items. Never "- " or "**" as plain text.
- Links have a short name. Never a raw URL.
- "Thanks" (or the sign-off of `mail-style.md`) and the signature are separate from the last paragraph.
- A reply has the divider `<hr align="center" size="2" style="margin-right:0cm; margin-left:0cm; width:98%">` before the quoted mail.
- `update-mail-draft` with HTML needs `--body-content-type HTML`, else the owner sees the tags.
- When a draft fails the layout check, rebuild only the layout: the same words, figures and recipients.

## 3. Hard rules for each draft

- **No bracket placeholder (code, planned).** Never "[to confirm]", "[date]", "[attach ...]" in the mail text. When a fact is missing, ask the owner before the draft (a decision or a question), or leave the point out and put it in the context file.
- **No position that the owner did not give.** A decision goes to `decisions.md` first. Never "Proposed position – check".
- **Promise only what exists.** No document, date, figure or attachment that you did not confirm.
- **Do not contradict a decision** that the owner took (`memory/decisions.md`, the owner's sent mails).
- **No internal tracking talk in the text**: no task list, plan, local file, memory file or side mail. The context file carries that.
- **No secret in writing.** Never copy a password, a token or a connection string into a draft, a context file, a Teams text or another file. This includes a password that a person posted in a chat. Write "the password in the mail of <date>".
- **No public correction of one person in a group mail.** A correction to one person is a short direct mail, a word in person, or nothing.
- **No meeting slot in a draft when the owner is not the organizer.** The owner of the topic sets the meeting ("@Name can you set up a meeting?"). When the owner is the organizer, give one concrete slot checked with `get-schedule` for each attendee, in their working hours and time zones.
- **Dates:** only the dates that the thread has or that the owner gave. Write the date, never "today" or "yesterday" for a past day. A date that you propose goes in the plan row.
- **Attachments:** attach a file to an unsent draft with `add-mail-draft-attachment` (`writes.md`, section 6), or write "ATTACH IN OUTLOOK: <path>" in the plan row and in the context file. To remove a wrong file: `permissions.md`.

## 4. Mechanics

- **Check before an update.** Get the draft by its id. When it is gone, look in Deleted Items (by subject, `isDraft`) and in Sent Items (by subject). Record "deleted by the owner" or "sent". Never create it again.
- **Read the current body before an update.** When the owner changed the draft (text is cut or changed), keep the owner's version and change only the stale point.
- **Read the thread again** for messages newer than the draft, and Sent Items for a later reply of the owner in this thread or a parallel thread. If the owner answered, do not draft.
- **One writer for each draft.** A drafter touches only the drafts and threads of its task list.
- **Message ids change** when a mail moves or a draft is sent. List the thread again before you read or update.
- **Links:** take the `webLink` field of the Drafts listing after the last write. Never build a link from the id.
- **Update a reply or forward draft with `--comment "<HTML>"`**: it keeps the quoted mail. The tool refuses `--body-file` there (`agents/drafter.md`).
- **Command-line limit (about 32,000 characters on Windows):** write the HTML to a file with the file tool, never with a shell here-document. Pass it with `--body-file <file>` and `--body-content-type HTML`, in an argument array, never in one shell string.
- **After each write, read the draft back** (`convert-mail-to-markdown --keep-quoted true`): the greeting, a key phrase, the signature, the quoted "From:" line for a reply, no `[` and no context text in the body.

## 5. Which draft

- **Current draft on the thread:** update it (with the rules of section 4).
- **No draft, and the owner must answer** (a question to the owner, a decision, a review, an approval, an escalation): a reply under the newest message, reply-all by default. If a colleague owns the answer, write a short internal mail to that person and say so in the plan row.
- **No answer needed** (newsletter, notification, FYI, Cc only, already answered, draft deleted by the owner): no draft. One line in the report with the reason.
- **Not sure, but a short reply helps** (an acknowledgement that a manager expects): a short draft marked "optional" in the plan row.
- **A major alert of an operations plugin:** a draft only after a drafter verified each fact of the alert in its source, and only when it has a new fact.

## 6. Teams texts

The run never posts a Teams text. A drafter writes its texts in `<run>/writes/<group>/teams-texts.md`. Only the main run writes `<workspace>/teams-texts-<date>.md`: it joins these files, and keeps the texts that are there. The form: one table (Chat | Ask | Reply), then one block for each chat that the owner can copy. Short, direct, first person, the voice of `mail-style.md`.

When a reply needs a decision, ask it first. No text for a recording notice, a meeting chat with no ask, or a chat that the team owns. At each refresh, read the chats where the owner wrote last and mark each text "✅ posted <time>" or "overtaken".

## 7. Documents

### A document that the owner asks for

When the owner asks for a document (a deck, a job description, a report, minutes):

- Start from the template or the build script that `memory/profile.md` names for that kind of document. For a deck (`.pptx`), start the document builder as in item 3 below, with the owner's ask: it always finds or makes a template.
- Name each fact source in the context file of the cover mail. Mark what the owner must check (for example a reporting line).
- The cover mail is a draft. Attach the file (`add-mail-draft-attachment`, `writes.md`, section 6), or "ATTACH IN OUTLOOK: <path>".
- For a document of another person (review, comments), the document reader (`agents/document-reader.md`) reads it first. Compare versions with `diff-drive-item-versions` when the owner changed the document.

### A regular document of the plan

`memory/profile.md` has a section "Regular documents", one line for each document: `<name> | <rhythm> | <who gets it> | <template or build script> | <folder of the finished file> | <"prepare with no question", or nothing>`. The run adds a line only on the owner's words.

1. An action of the plan can be a document that the owner makes, with a deadline. If its profile line names a template or a build script, ask one choice question at step 7: "Prepare a first version of <document> now?"
2. With no profile line, the plan row says what is missing. Ask the owner one time for the template.
3. On a yes, start `agents/document-builder.md` (strong model) in a sub-conversation (`INSTRUCTIONS.md`, "Harness capabilities"). Give it the profile line, the action, the first day of the store and the `command` arrays. Tell the owner in one line: the document is built in its own conversation, which the owner can open to change things. Read only its result file. For a deck, write its template in `profile.md` ("Deck template: <path>"), and tell the owner in one line which file.
4. In phase 1, build with no question only when the profile line says "prepare with no question", with a helper agent: nobody is there to steer a sub-conversation. Else write the question in `questions.md`.
5. A sub-conversation has its own permission check: a write from it (a cover mail draft) asks the owner there, never the main run.

The decisions, the write batch and the plan stay in the main run.

The file is a local draft. The run never shares, posts or sends it: only the owner does. A fact with no source is never in the document: a missing fact is a visible gap, never a guess.
