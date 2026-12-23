# Access to ask: files with no access

Some shared files give "access denied" to `ask-marcel-office-sync` or to a live read. The run lists them in the plan, and prepares one request for each person who shared them.

A file with no access is never a reason to stop an item. The draft, the context file or the plan row says that the file was not read, and why.

## 1. Sources

In each run with a plan, also a refresh, the main run makes the list at step 8 (`INSTRUCTIONS.md`), from two sources:

1. The file that `changes` gives in `noAccessFile` (`<run>/no-access.json`). `changes` takes the `no-access` rows of the problem files of the store runs after the cursor (`problems.jsonl` of `ask-marcel-office-sync`). Its `files` list has one entry for each file: `sourceKind`, `source`, `place` (the chat, or the thread note), `day`, `file`, `messageId` and `url`. A field that the source does not give is null. Its `whole` list has each new full chat or channel that refuses the owner: `sourceKind`, `source` and `place`. `changes` keeps the known ones, so an item is in `whole` one time only. The `unread` list has the lines of the problem files that `changes` could not read: `path`, `line` (for a bad line only) and `why`. Do not read the problem files or the `_sync-report.md` files by hand.
   Each `ask-marcel-office-sync` command of ask-marcel keeps the problem files 30 days (`--keep-runs 30`). When the cursor is older than that, the list can miss files: `gap` is true.
2. Each live read of this run that gave "access denied". The researcher, the document reader and the document builder write each one in their result files: `No access: <file name> | <where> | <date> | <link>`.

## 2. Who shared the file

An entry has no person. When `url` is not null, it is the link of the file. Open the store note of `place` (for a chat: `Chats/<chat>/<day>.md`). Find the message by its `messageId`, else by the file name. Take the sender and the time.

When no note has the file name, do one live read. For a mail folder: `search-mail-messages` with the file name. For a chat: find the chat id with `list-chats`, then read the messages of that date with `list-teams-chat-history`. When the read finds nothing, write "who: not found", and make no request for that file.

## 3. New or known

The key of a file is its name and its place (the chat, or the mail thread). Before a file goes into the list, look for its key:

| Where | It means | What the run does |
|:---|:---|:---|
| `memory/feedback.md`, heading "Access: ignore" | The owner said "ignore" | Leave the file out. Set "last used" of the rule to today. |
| `memory/follow-ups.md`, an open row "Access to <file name>" | The request is out | One `waiting` item. No second request. |
| Nowhere | A new file | A full row in "Access to ask", and a request. |

## 4. The plan

- **Header (control):** "No access: <n> files (<new> new), <w> chats or channels, <u> lines not read; the list can miss files: no run for more than 30 days". `plan` writes this line: `<n>` is `noAccess`, `<w>` is `noAccessWhole`, `<u>` is `noAccessUnread`, and the last part comes from `noAccessGap`. Each part after the files shows only when it is not 0 or false. Give the count of the new files in `noAccessNew` of the text file (`plan-commands.md`). `plan` does not count the live reads (source 2): write them in `needToKnow`.
- **"Access to ask"**, a section of the text file (`plan-commands.md`): one table of the new files: File | Where it was shared | Date | Who shared it | Link | Request. The Request cell links the draft (`webLink`) or the Teams text file.
- A known file is only a `waiting` item.
- **"Chats and channels with no access"**, under "Access to ask": one table of the `whole` items: Chat or channel | Source. No request: only the owner of the chat or channel can give access, and the owner decides.
- **"Lines not read"**, under "Access to ask": one table of the `unread` items: Path | Line | Why. No request. When a why says "version <v>, not 1", the store has a newer `ask-marcel-office-sync`: write in "Need to know" that the no-access list is not complete.

## 5. The request

Make one request for each person, for all the new files of that person. The main run gives the requests to one drafter as a topic group of their own (step 9).

- One or more files came by mail: one reply draft under the newest of these mails, to that person only. Obey the draft rules (`drafts.md`): no context in the body. The text names each file and asks for read access.
- All the files came in chats: one Teams text in `teams-texts-<date>.md` (`drafts.md`, section 6).
- Who is "not found": no request. The row says so.

Then write one row in `memory/follow-ups.md` for each file:

| Column | Value |
|:---|:---|
| Who | The person who shared the file |
| What | "Access to <file name>" |
| Message id | The id of the message that shared the file |
| Thread or chat | The place |
| Chase on | 7 days later |

## 6. Close and ignore

- **Close:** close the row ("closed <date>: access works") only when a read of the file works: a live read of the link, or the file is in the store. `ask-marcel-office-sync` never tries a refused file again. So the file does not come back in a later list, and it can still have no access. At the chase date, try one live read of `url`. An `accessDenied` hint names the cause of a refused link: the link is only for some persons, it was removed, or it expired.
- **Ignore:** when the owner says "ignore" for a file, close its row ("closed <date>: ignored"). Then add a rule to `memory/feedback.md` under the heading "Access: ignore": `<file name> | <place>`, with the date, the cause and "last used".

Why `feedback.md`: `follow-ups.md` holds open items only, and `tidy` moves a closed row to the archive. The run does not read the archive in full, so a closed row cannot stop a file that comes back.

The run reads `feedback.md` at each start. Each run that leaves the file out sets "last used". After 60 days with no use, `tidy` only proposes to remove the rule, and the owner decides (`memory.md`). So "ignore" stays until the owner removes it.
