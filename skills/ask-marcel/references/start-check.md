# Start check: the lists that are seldom there

Step 1 of `INSTRUCTIONS.md` runs `check`. Do the line of each list that is there and not empty, in this order, before step 2.

- `moved`: `.auto-chef/` is `.marcel/` now. Show the owner `moved.page` and the files of `moved.look`, then delete `.marcel/moved.json`. Never delete it before the owner saw them. In phase 1, only write it in `questions.md`. The file stays: phase 2 shows the news, then deletes it.
- `oldWorkspace`: `.auto-chef/` is beside `.marcel/`. Show the owner both. After a yes, move the old one out of the workspace.
- `itemsUnread`: `.marcel/items.json` cannot be read, so no plan can come. Tell the owner this and the reason, in phase 1 in the closing message, and stop before step 2: no collect, no plan, no `<pending-file>`. Each later start looks again. Never write or delete `items.json` yourself. If he has a backup, it can bring the open work back, and what is newer than the backup then stands only in the archive folder: `references/backup.md`, only after his yes. A question of the owner on his mail still gets its answer.
- `invalidPlugins`: show each file and its reason. Ask the owner: repair it, or move it out. Continue with the rest. In phase 1, ask nothing and change no file: write each file and its reason in "Need to know" of the plan, and the question in `questions.md` for phase 2.
- `missingResearchTools`: one line for each tool in "Need to know".
- `overLimit`: a warning, not a stop (`references/memory.md`, "Over the limit").
- `staleFollowUps`: ask the owner to close or to keep each row (`references/memory.md`, section 2). In phase 1, write the rows in `questions.md`.

## The sign-in ends soon

`collect` renews the sign-in in its last 2 hours, in a browser window that closes after about 90 seconds, also while somebody types. So with the owner, renew it before, in a window that waits 5 minutes. `ask-marcel-office-auth status` opens none. When its `session` has `endsInSeconds` under 9000, or no `endsInSeconds`, say this to the owner just before `collect`, in his language: "A browser window can open now to renew your Microsoft sign-in. It should close by itself in about a minute. If it asks for your password or your phone, that is your normal Microsoft or company sign-in: sign in there yourself, never here in the chat. You have 5 minutes." Wait for no answer: run `login --renew` of that tool as a background command, and start `collect` after its end. When it fails, say so in one line and start `collect` all the same: a short window can then come one more time. With `browser_missing`: `browser.md`. Do this one time in a run, and never in phase 1, after a login in this run, or on a Linux computer with no screen (`browser.md`).
