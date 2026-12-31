# Folder roles

## 1. The roles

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

## 2. The questions at the first start

1. List the real mail folders of the mailbox (`store/Mailbox/`, or `list-mail-folders` of `ask-marcel-office-read` when the store is not ready). If `memory/folder-rules.draft.md` exists, read it: it can suggest a role for some folders.
2. For each folder, ask the owner what the folder is for, with a choice question. The options are roles of section 1: first the role that the name, the draft and the last 20 mails suggest, with "(Recommended)", then the other likely roles. The owner can type another use. Ask about all the folders (at most 4 questions in one call, when the tool takes more than one), then one last question: "Is the table correct?".
3. Write `memory/folder-rules.md` with the owner's answers. Delete the draft file after the owner's yes.

**An old `folder-rules.md` with no Role column:** ask the role of each folder one time, then write the file again with the Role column.

## 3. Mail that an update did not read

The digest says "Not read yet" with a number of folders or conversations. The update gives no names, so look live with `ask-marcel-office-read`, before the triage. Only read: move nothing, and mark nothing as read.

1. `list-mail-folders-delta` gives all the folders at each depth, with their counts. Follow `next-page`. If it fails, use `list-mail-folders`, and `list-mail-child-folders` for each folder that has some.
2. `list-mail-messages --filter "receivedDateTime ge <since>" --select id,subject,from,receivedDateTime,conversationId,parentFolderId,bodyPreview --orderby "receivedDateTime desc" --top 200` gives the new mail of all folders in one list. `<since>` is the value of `changes`. `parentFolderId` tells the folder of step 1. Use `next-page` at most 4 times.
3. Leave out Sent Items, Drafts, Outbox, Deleted Items and Junk Email, and each mail that the digest or the store has (the same sender, subject and time). Give the others to the triage as news.
4. If step 2 fails or has still more pages: take the folders one by one with `list-mail-folder-messages --mail-folder-id <folder>` and the same options. First the folders that the last plan names as not looked at, for the last 7 days. Then those with unread mail, the highest count first. At most 20 folders in one run.
5. Write in "Need to know" which folders you did not look at: at most 5 names, then the number of the others. If you looked at all, say so.

For a group: `list-group-threads`, the newest first, and only the threads after `<since>`.
