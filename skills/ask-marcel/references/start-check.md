# Start check: the lists that are seldom there

Step 1 of `INSTRUCTIONS.md` runs `check`. Do the line of each list that is there and not empty, in this order, before step 2.

- `moved`: `.auto-chef/` is `.marcel/` now. Show the owner `moved.page` and the files of `moved.look`, then delete `.marcel/moved.json`. Never delete it before the owner saw them. In phase 1, only write it in `questions.md`. The file stays: phase 2 shows the news, then deletes it.
- `oldWorkspace`: `.auto-chef/` is beside `.marcel/`. Show the owner both. After a yes, move the old one out of the workspace.
- `itemsUnread`: `.marcel/items.json` cannot be read, or it is not there although this folder had open work. So no plan can come. Tell the owner this and the reason, in phase 1 in the closing message, and stop before step 2: no collect, no plan, no `<pending-file>`. Each later start looks again. Never write or delete `items.json` yourself. With the owner in the chat, do "The open work is damaged" below: a backup goes back with `references/backup.md`, only after his yes. A question of the owner on his mail still gets its answer.
- `invalidPlugins`: show each file and its reason. Ask the owner: repair it, or move it out. Continue with the rest. In phase 1, ask nothing and change no file: write each file and its reason in "Need to know" of the plan, and the question in `questions.md` for phase 2.
- `missingResearchTools`: one line for each tool in "Need to know".
- `overLimit`: a warning, not a stop (`references/memory.md`, "Over the limit").
- `staleFollowUps`: ask the owner to close or to keep each row (`references/memory.md`, section 2). In phase 1, write the rows in `questions.md`.

## The open work is damaged

Only with the owner in the chat. In phase 1, and in any run without him, only say that the file is damaged, with the reason. Ask nothing and change nothing.

1. Run `<ask-marcel> items --damaged --workspace <workspace>`. It changes nothing. When it stops, say its reason and change nothing by hand. With `runOpen: true`, end that run first, or wait two hours after its start.
2. Ask one question, in his language. The parts in [ ] only when they are true:

   "The file with your open work is damaged. <What is left.> [There is a backup of <day of backup.at>, <backup.days> days old, with <backup.items.all> items, <backup.items.open> of them open. It also brings back the older memory.] [I found no backup in this work folder.] [I found no backup that I can read.] [I cannot read these files in the backup folder: <file>, <reason>.] What shall I do? I never delete the damaged file."

   "No backup in this work folder" is only for no `backup` and an empty `backupsUnread`. With files in `backupsUnread` and no `backup`, say "no backup that I can read" and name them.

   <What is left> is one of these. Never mix them:
   - `lostAtLeast: false`: "I can still read <readable.all> of <readable.all + lost> items, <readable.open> of them open." With `lost` over 0, also: "Up to <lost> items are lost."
   - `lostAtLeast: true`: "I can still read <readable.all> items, <readable.open> of them open." With `lost` over 0, then "At least <lost> more are lost.", else "I cannot see how many are lost." Never say "of" a total here.

   The choices:

   - "Keep what can be read". With `readable.all: 0`: "Start with an empty list".
   - "Put the backup of <day> back", only with `backup`.
   - "Change nothing now", for example because a backup is in another place.

   `advice` names the one that stands first, with "(Recommended)": `keep` the first, `backup` the second. With `backup`, say why: "The backup has each item that I can still read, and I know of nothing newer", or with `readable.all: 0` "I can read nothing any more, and the backup has <backup.items.all> items". With `newerPlan`, never say that the backup is complete. Say: "My last plan is newer than this backup. After it is back, I take the newer work from the plan." Then do that right after the restore, before any new item: each open row of `newerPlan` that the backup does not have comes back with an `add` and its old `id`, as in the next section.
3. Do what he chose. No clear answer changes nothing: it is "Change nothing now".
   - Keep: run the same command with `--apply`. Then tell him `kept`, the damaged file under its new name. With `renumbered`, name both numbers of each pair: it can be the same work two times.
   - Nothing now: make the folder `<workspace>/backups/` when it is not there. Then say "I changed nothing, and I make no plan while the file is damaged. Your mail questions work as usual. With a backup from another place, put it into <full path of this folder> and start me again. I ask you again at the next start." Then stop.
   - Backup: `backup.md`, section 2, with `backup.file`. It shows what comes and what goes, and asks for its own yes.
4. With `lookBack: true`, say: "I look again at the last 14 days of mail, your last plan, your open To Do tasks and your unsent drafts. What still asks you something comes back into the plan. Items that you closed before the last plan do not come back, so it can be fewer than were lost. One that you closed after it can come back: I name it, and you tell me. Work that stands in none of them does not come back by itself."
5. Run `check` again, and go on with the run.

### When the file is not there, or a folder is in its place

`itemsUnread` says it, and `items` and `plan` stop with the cause `items-missing`, also in phase 2. A new work folder has no such message. Never begin with an empty list by yourself.

- **A folder in its place:** the program changes nothing. Ask the owner to move this folder, or do it after his clear yes: to a new name beside it, never delete it. Then run step 1 again.
- **The file is not there:** steps 1 to 5 above, with other words. `lastList` is the list of the last run (`at`), and `readable` counts it. Say: "The file with your open work is gone. I have the list of my run of <day of lastList.at>, with <readable.all> open items." With `readable.all: 0`, all was closed in that list: say so, and never bring back the work of an older one. Then the parts on the backup, and "What shall I do?" The first choice is "Take the list of <day>": `--apply`. With `lastList: null`, say "I have no list of it, but your last plan still shows the work", and the first choice is "Start with an empty list, and fill it from my last plan". In "Change nothing now", say "missing" and not "damaged".
- After `--apply`, also read `lastPlan`, as in the next section. An item can be in both. The plan is newer only when the time at "Updated" in its head is after `lastList.at`. Never take "Made": that is the first run of the week. "Updated" is in the owner's zone, and `at` is UTC. From a newer plan, give the item with an `update` the title, the date and the kind that the plan shows. The title is without the words of the deadline and the links. The table of the row tells the kind. With an older plan, only the list counts: bring nothing back from that plan. With `lastList: null` there is no list, so the plan counts, also an old one.

## The look at the last 14 days

The digest asks for it after items were lost, in each run until one made its plan. The news of the run comes as usual. Also list the mail live and choose the threads as in `store-setup.md`, section 4. Compare each one with all items of `.marcel/items.json`, also the closed ones: work that is there gets no second item. The mail does not show all: read also the annex of the last plan (`<run>/plan-before.md`, or the newest `ask-marcel-plan-*.md`), the open To Do tasks and the unsent drafts. An open row there that is not in the file comes back with an `add` and its old `id`. Name each such item to the owner: he can have closed it. In phase 2, leave out a question that names an item that is not there any more, and tell the owner.

## The sign-in ends soon

`collect` renews the sign-in in its last 2 hours, in a browser window that closes after about 90 seconds, also while somebody types. So with the owner, renew it before, in a window that waits 5 minutes. `ask-marcel-office-auth status` opens none. When its `session` has `endsInSeconds` under 9000, or no `endsInSeconds`, say this to the owner just before `collect`, in his language: "A browser window can open now to renew your Microsoft sign-in. It should close by itself in about a minute. If it asks for your password or your phone, that is your normal Microsoft or company sign-in: sign in there yourself, never here in the chat. You have 5 minutes." Wait for no answer: run `login --renew` of that tool as a background command, and start `collect` after its end. When it fails, say so in one line and start `collect` all the same: a short window can then come one more time. With `browser_missing`: `browser.md`. Do this one time in a run, and never in phase 1, after a login in this run, or on a Linux computer with no screen (`browser.md`).
