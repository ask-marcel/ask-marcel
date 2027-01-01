# Store set-up

The first start copies the last 3 days of the small sources to the store. Each later `collect` adds the new items, and `ask-marcel-office-sync` deletes nothing, so the store grows by itself (a size limit: section 5). Older items come from the live search and `ask-marcel-office-sync get` (`agents/researcher.md`). Only one sync runs at a time. Never start `store-setup` or a second `ask-marcel-office-sync` while `check` gives `storeSync.running: true`.

Give only one of `--days` and `--since`: `store-setup` refuses both.

## 1. The first sync: 3 days, no question

Do it when `check` gives `storeSetUp: false`: the store has no source, so `collect` cannot update it. It is always with the owner, at the first start, never in phase 1.

1. Check the sign-in (`INSTRUCTIONS.md`, step 1, "Sign-in"). `ask-marcel-office-sync` never opens a browser: with no sign-in, `store-setup` stops (`not_authenticated`).
2. If `<workspace>/.marcel/memory/profile.md` is not there (`check` does not name it), make the whole file now, before the sync (`memory.md`, section 4, "`profile.md`"). The store files each item under a day of its "Time zone:" line. Ask the folder roles and the other missing files during the sync, not before it.
3. Ask no question about the sync. Run this command as a background command: `<ask-marcel> store-setup --workspace <workspace> --days 3 --mailbox --calendar --todo-lists all --chats all`. Never add or offer `--people` (`question-routes.md`, section 5).
4. When the sync starts, the first line of the answer to the owner says three things in plain words. The run now waits for the first sync (the first copy of the last 3 days of your mail, calendar, tasks and chats to this computer). The owner has nothing to do, and can do other work. The run continues by itself when the sync ends: `check`, then the first plan. The set-up summary comes after this line. Never give "ask-marcel-office-sync" or "background" alone as the status. The time limit is 4 hours.
5. While the sync runs, start each answer with one status line: the run still waits for the first sync, since <time>. When the owner asks for the progress, give three facts only: the time since the start, the last line of the sync output, and the count of files in each source folder. Never guess the time left.
6. When the sync ends, say so in the first line, and name each source of `notCopied` with its reason: the next runs bring it. With `ok` false and no `notCopied`, show `lastLine` and stop. Else run `check` again and continue the run. The first run after the set-up is the baseline (`INSTRUCTIONS.md`, step 3).

## 2. More sources, at the end of the first run

1. First tell the owner in plain words what the run did and why: "To start fast, I copied only the last 3 days of your mail, calendar, tasks and chats to this computer. Each run adds the new items, so this copy grows by itself. When a draft needs an older mail or document, I search it live." With a copy older than this run, leave out its first sentence, and say that the copy was there already. Do not use "sync", "store" or "background" alone in this message: say what happens.
2. Then ask one choice question with more than one answer permitted. No choice is also a valid answer. Ask: "Do you also want a local copy of these sources?" Give no "(Recommended)" option.

   | Option | Its line | Flags |
   |:---|:---|:---|
   | "Team spaces" | The Teams channels and the group inboxes | `--teams all --groups all` |
   | "Files" | OneDrive and the SharePoint sites | `--onedrive --sites all` |
   | "Notes" | The OneNote notebooks | `--notebooks all` |
   | "Plans" | The Planner plans | `--plans all` |

   With no choice tool, write the four lines as a numbered list. The owner gives the numbers, or "none".
3. On one or more choices, run `<ask-marcel> store-setup --workspace <workspace> --since <the first day of the store> <the flags of the chosen options> --background`. The store has one first day for all its sources. It returns at once with `background`, `pid`, `startedAt`, `sources` and `marker`. Tell the owner in one line: the copy of these sources runs by itself, and the owner can close the session.
4. With no choice, start nothing.

**The time zone.** `store-setup` and each `collect` give the zone of the profile to the store. The zone is an IANA name, never "India Standard Time": with such a name, the store keeps the zone that it has. When the output has `zoneKept`, the store did not take the zone: the plan header tells the owner. On a trip, change nothing. Change the line only when the owner says that the zone changed.

The run does not offer more history. If the owner asks for it ("go back 30 days"), run `store-setup --workspace <workspace> --days <n>` with the flags of each source of the store but never `--people`, and `--background`. With a size limit, change the limit first (section 5).

## 3. A run while a sync runs

`check` gives `storeSync`: `null` with no record, else `status` (`running`, `done` or `failed`), `running`, `background`, `startedAt`, `sources`, `endedAt`, `exitCode` and `lastLine`.

| `status` | What the run does |
|:---|:---|
| `running` | `collect` starts no second sync. It gives `storeBusy: true` and `ok: false`, the `ask-marcel-office-sync` source has `status: "busy"`, and the exit code is 3: the run goes on. Make the plan from the store as it is. Write in "Need to know" that the copy of the added sources still runs, since `startedAt`. Run `done` as usual: it gives `moved: false` with a `reason`, and the cursor stays. |
| `done` | Continue as usual. `changes` gives `extensionBaseline`: the count of the items that the sync added, left out of news one time. |
| `failed` | The sync failed or stopped with no result. Tell the owner `notCopied` of `check`: `collect` asks for these sources again by itself. With no `notCopied`, say nothing. |

`setUpAgain`: a set-up for older days did not begin, and no run does it by itself. Offer the owner its days and `sources`. After his answer, first delete `.marcel/set-up-again.json`, then start it on a yes. In phase 1, write only the offer and this file name in `questions.md`.

While a sync runs, `store-setup` refuses a second one with exit code 1. Wait for its end, then run `store-setup` again.

## 4. The first plan: the open threads of the last 14 days

At the first run only (`baseline` is true), the store holds 3 days, `changes` gives no news, and `since` is 2 days before the run. Give the triage the messages, notes and chat day notes of the last 2 days in the store, and the live chats (`INSTRUCTIONS.md`, step 3, item 2). Also list live the Inbox and each folder with a work role (`folder-roles.md`), for the last 14 days, headers only:

`list-mail-folder-messages --mail-folder-id <folder> --filter "receivedDateTime ge <date>T00:00:00Z" --select id,subject,from,receivedDateTime,conversationId,bodyPreview --orderby "receivedDateTime desc" --top 200`

Use `next-page` when the result has more. Give a thread to the triage when its newest message asks the owner something. Skip it when Sent Items has a mail of the owner with the same `conversationId`. Read such a thread with `ask-marcel-office-sync get`. After a restore, the digest says what mail this run can miss: tell the owner.

## 5. The size of the store

A size limit keeps only the items of the last `<n>` days in each source: mail threads, events, tasks, chat days, channel posts, group inbox threads, OneNote pages and library files. A prune never removes people or SharePoint lists.

A prune changes only the copy on this computer, nothing in Microsoft 365. `ask-marcel-office-sync get "<key>"` brings back a pruned mail thread or file. A pruned chat day, post or page does not come back by itself.

What stays after a prune:

- Each thread with a mail in a kept folder. The kept folders have the roles "own action" and "waiting for others" (`folder-roles.md`), never the Inbox. With no folder for a role, give none.
- Each thread with a context file. The program writes this keep list itself.
- Each thread with an open flag or an unsent draft, and each open task.
- An open follow-up or decision stays only with a context file, or with a mail in a kept folder.
- A note with the owner's own words: one that he changed moves to `_archive/kept/`, and one of which nobody knows if he wrote in it stays.
- Any other OneNote page or channel post stays only when it changed in the last `<n>` days. A library file stays while a kept thread or chat day links to it.
- A prune also removes the old items of `Picked/`. Each source of a context file names the mail key (`drafts.md`, section 2) to get it again.

The steps:

1. Offer the limit at the end of the first run, after section 2, and when the owner asks. Never in phase 1: write the question in `questions.md`.
2. Run the dry run: `<ask-marcel> store-prune --workspace <workspace> --days 30 --keep-folder "<own action folder>" --keep-folder "<waiting for others folder>"`. It deletes nothing and keeps no setting. `summary` gives each source's counts to prune and keep, and size to free.
3. Tell the owner in plain words what the limit does, what stays, and the lines of `summary`. Say that a OneNote page nobody edited for `<n>` days leaves the store. Say that no clean-up deletes the owner's own words, and where such notes go (the list above). Then ask one choice question: "Keep only the last 30 days on this computer, in each source: mail, calendar, tasks, chats, team posts, group inboxes, OneNote pages and files? The older items stay in Microsoft 365." Options: "30 days (Recommended)", "90 days", "No limit".
4. The yes holds only for the number and folders of the dry run. For others, do a new dry run and ask again.
5. On a yes, run the same command with `--apply`. It prunes, and keeps the setting in `.marcel/store-prune.json`. Tell the owner the lines "pruned" and "freed" of `summary`, and that a source added later goes back only `<n>` days too. Then `collect` prunes after each store update that is done: its result has the row `{ "source": "prune", "status": "done" }`.
6. For no limit, run `<ask-marcel> store-prune --off --workspace <workspace>`. It deletes nothing.

`store-prune` refuses while a store sync runs, and on a store with no source: offer it again at the next run. A prune that fails keeps no setting.

`changes` gives `pruned`: the count of the mails that a prune removed. No pruned item of any kind is news or an owner's change. `check` gives `store`: `megabytes`, `pruneDays` (`null` with no limit) and `keptSkip`.

At each run, read `store` of `check`:

- `pruneDays` is `null`, and `megabytes` is over 1024: write one line in "Need to know": the size, and the offer of a size limit.
- `keptSkip` is not empty: `.sync-settings.json` keeps these kinds of source out of each prune (a setting from a run of `ask-marcel-office-sync` by hand). So the limit does not cover them. Tell the owner the kinds, and write them in "Need to know".

## 6. The first run after a package update

After the update that keeps the quoted part of each mail, the store update writes each mail and group thread again one time. They are not news: `changes` counts the group threads in `extensionBaseline`. If it stops at the time limit of `collect`, the source `ask-marcel-office-sync` is failed and the cursor stays. Tell the owner that the next `collect` continues there, and that nothing is lost.

When `items` gives `noDeadlineYet`: read the titles and context files of these items, and give each a `deadline` with `update`: its day, also when over, or null. Once in a run: the next run asks for others (`noDeadlineLeft`).
