# Memory files

Plain Markdown files in `<workspace>/.auto-chef/memory/`. They hold only what Microsoft 365 does not hold. The run writes them, the owner can edit them, and scripts check them.

No file can grow with no stop: each file has a limit, and `tidy` moves the old part to the archive.

## 1. The files

| File | Content | Limit | What leaves |
|:---|:---|:---|:---|
| `folder-rules.md` | The role of each mail folder of the owner, and which mail goes there | 50 lines | It is a state, not a log: a new rule replaces the old rule |
| `profile.md` | Facts and settings of the owner: who the owner is, time zone, the languages, draft and document settings, sources, tool notes | 3 KB | It is a state: a new fact replaces the old fact |
| `feedback.md` | The bans and the tastes of the owner, each rule with a "last used" date | 12 KB | A rule that no run used for 60 days: `tidy` (planned) proposes its removal. Rules moved into the package, merged, or deleted, with the owner's yes |
| `mail-style.md` | Style patterns from sent mail and edits, with examples | 10 KB | At the limit, merge a pattern with its twin before you add one. Raw diffs deleted after 14 days |
| `decisions.md` | Each answer of the owner, with its date | 8 KB, last 30 days | Older rows to the archive. A lasting decision becomes a rule in `feedback.md` |
| `follow-ups.md` | The one register of the waiting items: who owes the owner what, the chase date, the state | 8 KB, open items only | A closed item goes to the archive on the day it closes. An open item older than 60 days is stale (section 2) |
| `key-dates.md` | Deadlines and fixed dates | 6 KB, future dates only | A past date goes to the archive after 7 days |

`check` compares each file with its limit, and lists each file over it in `overLimit`.

The owner's knowledge is in three places: `profile.md` (facts and settings), `feedback.md` (bans and tastes), and the optional rule plugin `plugins/delegate.md` (who owns which topic). With no `delegate` plugin, the owner of each area is in `profile.md`. A rule that says who owns a topic goes to the plugin, not to `feedback.md`.

Other data in `.auto-chef/`:

| Data | Kept |
|:---|:---|
| `runs/<stamp>/` | 2 days |
| `research-cache/` | 14 days for each entry |
| `context/` (`drafts.md`, section 2) | 90 days after the last change of each file |
| `learn/snapshots/` | 14 days after `diff` found the draft sent or deleted. A snapshot folder older than 60 days, also with open drafts |
| `learn/candidates.md` | 30 days after `Last seen` |
| `writes.jsonl` | the lines after the cursor. `tidy` deletes the older lines |
| plan files, clean-up files, ops alerts files and Teams text files in the workspace root | 4 weeks, then `.auto-chef/archive/plans/` (planned) |
| `.auto-chef/archive/plans/` | 12 months, then deleted with the owner's yes (planned) |
| plugin data (the `output` folder of the plugin) | the `keep_days` of the plugin. With no `keep_days`, the data stays |
| `memory/archive/YYYY-MM/` | 12 months, then deleted with the owner's yes |

Search the archive only for a thread, a person or a topic of the run. Never read it in full.

## 2. Formats

Each file starts with one header line that says what it holds and its limit. Keep one item on one line or one table row, so that a script can count and move it.

- `folder-rules.md`: one table: Folder (the real name in the mailbox) | Role | What goes there | Example. One section "Never" (the folders that are never a target). One table "Move rules": Type | Target folder | Yes on (`writes.md`, section 8).
- `profile.md`: sections Owner, Time ("Time zone: <IANA name>"), Language ("Primary: <language>", "Other: <languages>"), Drafts and documents ("Deck template: <path>"), Regular documents (`drafts.md`, section 7), Sources, People facts, Tool notes. One fact on each line.
- `feedback.md`: numbered rules, grouped under headings (Plan, Drafts, Customers, People). Each rule: the rule in one line, then "(<date>, <cause>)", then "last used: <YYYY-MM-DD>". The run sets "last used" to today when the rule changed an output of the run.
- `mail-style.md`: numbered patterns: the pattern in bold, one short example (before → after), the evidence (date, mail).
- `decisions.md`: Date | Topic | Question | Answer | Recommended | Source.
- `follow-ups.md`: Since | Who | What | Chase on | Message id | Thread or chat | State (open, chased <date>, closed <date>). The message id is the key: the `internet_message_id` of the mail (it stays the same after a move), or the id of the chat message. A row with no message id gets one at the next run. `tidy` moves a row with `closed <date>` to `memory/archive/<YYYY-MM>/follow-ups.md`. An open row whose Since date is older than 60 days is stale: `check` lists it in `staleFollowUps`, and the run asks the owner to close it or to keep it. A kept row gets "kept <date>" in State, and it is stale again 60 days later.
- `key-dates.md`: Date | What | Source | Who.

## 3. Folder roles

The package knows no folder name: each owner names and uses folders in a different way. The package knows only roles, and `folder-rules.md` maps each real folder to one role. An owner with no folder for a role has none, and the run skips that role. Two folders can have the same role.

| Role | What the folder holds | What the run does |
|:---|:---|:---|
| inbox | New mail, not sorted | The triage reads it. The clean-up proposes a target folder for each thread. |
| own action | Threads where the owner must act | Each thread gets a dated plan row (do on). |
| waiting for others | Threads where the owner waits for an answer or a delivery | It is a view of `follow-ups.md`. |
| to read | Mails to read, with no answer | Each thread gets a plan row with a read-by date. |
| client problem | Open problems of a client | Each thread gets a dated plan row. |
| reference | Mails to keep for later use | No plan row. The clean-up does not move mail out of it. |
| archive | Closed threads | No plan row. It is the target of an Archive verdict. |
| no role | Any other use | The run never proposes a move into it. Its new mail is news, as in each folder. |

Own action, waiting for others, to read and client problem are the **work roles**: each thread in a folder with a work role has a row in the plan.

The system folders of Outlook (Inbox, Drafts, Sent Items, Deleted Items, Junk Email, Outbox) are in each mailbox, so the package can name them. Inbox has the role inbox.

**`follow-ups.md` is the truth for the waiting items.** It is the one register of who owes the owner what, with the message id as key. Give each open row also as a `waiting` item (`plan-commands.md`).

The folder with the waiting-for-others role is only a view: at each clean-up, the run proposes the moves that make the folder agree with the file. A thread with an open row goes into the folder. A thread with a closed row goes to the archive role. A To Do task or a plan row that does not agree with the file is wrong: the clean-up corrects it.

## 4. First start

`check` reports each missing file in `missingMemory`. Ask the owner for each one before the run continues, `folder-rules.md` first.

**Folder roles:**

1. List the real mail folders of the mailbox (`store/Mailbox/`, or `list-mail-folders` of `ask-marcel-office-read` when the store is not ready). If `memory/folder-rules.draft.md` exists, read it: it can suggest a role for some folders.
2. For each folder, ask the owner what the folder is for, with a choice question. The options are roles of section 3: first the role that the name, the draft and the last 20 mails suggest, with "(Recommended)", then the other likely roles. The owner can type another use. Ask about all the folders (at most 4 questions in one call, when the tool takes more than one), then one last question: "Is the table correct?".
3. Write `memory/folder-rules.md` with the owner's answers. Delete the draft file after the owner's yes.

**An old `folder-rules.md` with no Role column:** ask the role of each folder one time, then write the file again with the Role column.

**The other files:** when a file is missing, create it with its header and an empty table, and tell the owner in one line. `feedback.md` starts empty. `mail-style.md` gets a seed from the sent mail (`learn-loop.md`, section 8).

**`profile.md`:**

1. Run `my-quick-context` with the `command` array of `ask-marcel-office-read`. Write in `profile.md` each fact that it gives, with its source ("Microsoft 365, <date>"): the name (`user.displayName`), the role (`user.jobTitle`), the time zone (`tenantTimeZone`, as an IANA name), the locale (`tenantLocale`) and the working hours (`tenantWorkingHours`).
2. Never ask the owner a fact that the tool gave, also the time zone and the working hours. Tell the owner in one line what the run wrote.
3. Ask only the facts that the tool did not give, in one round of choice questions. Ask the primary language (one choice: the language of the locale first, with "(Recommended)"), then the other languages (multi-select, zero or more). The job title is the role: never make up role options. With no job title, ask the role as an open question.
4. If the command fails (no sign-in, no network), ask the owner the name, the role, the time zone and the languages. The recommended primary language is the language of the owner's messages in this run. Recommend the time zone of the computer (`tzutil /g`, as an IANA name), never a guess from the name or the language.

## 5. Size limits of the other files read at the start

| Files | Limit | Who checks |
|:---|:---|:---|
| Each plugin file | 5 KB | `check` |
| All the plugin files together | 50 KB | `check` |
| `INSTRUCTIONS.md` | 4,000 words | the gate `scripts/check-skill-words.ts` of the repository |
| Each file of `references/` | 2,000 words | the gate `scripts/check-skill-words.ts` of the repository |

No file only grows. A new rule in a memory file, a plugin file or the package text replaces or merges an old rule. A rule that moves into the package replaces or merges an old text of the package.

## 6. Over the limit

`check` lists a file in `overLimit` when the file is larger than its limit. Over the limit is a warning, not a stop: the run continues. In a full run, the clean-up is the first question to the owner. In phase 1 of a morning run, write the warning in "Need to know" and in `questions.md`. Phase 2 asks the clean-up first.

The clean-up of each file:

- `feedback.md`: the rules that are general (move to the package), the rules that say the same thing (merge), the rules with a "last used" date older than 60 days (delete). `tidy` will propose them (planned): until then, read the dates by hand. One choice question for each group.
- `mail-style.md`: the patterns to merge, with the merged text.
- `profile.md`: the facts that a newer fact replaced.
- A plugin file: shorter rules. A general rule moves to the package and replaces an old text there.
- The registers: `tidy` moves the old rows without a question.

Write the result only after the owner's yes.
