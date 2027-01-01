# A newer version of Ask Marcel

`paths` gives `update` when there is a newer version that the owner did not hear about yet. Ask Marcel only tells the owner. Never download or install a version by yourself, and do not open the release page.

## 1. When to say it

- **A run with the owner:** one question, the last one of step 11. The batch of writes and each other question come first: a yes sends the owner away to install. Not in a run that asked for the background update.
  - At this place, always do section 2, also when `paths` gave no `update`: an AI app can end the check that `paths` starts. With nothing to write, there is no batch, and it comes at the same place.
  - A run that finds nothing new stops at step 3. First tell the owner that nothing is new. Then do section 2.
- **One question:** one line, after the answer. Never before it.
- **A scheduled run (phase 1):** last, run `update --line`. When it gives `line`, add it to the closing message. Ask nothing, and write nothing about it. Phase 2 asks. Say the line in the language of the owner. Do this also when the run stops at step 3, but not when it stops after step 1. With `null`, or when the command fails or is not known, say nothing about it: it is no fault of the run. Never run another `update` here.
- One time in a conversation. The line of phase 1 does not count: phase 2 can be in the same conversation. Not in a conversation with a plugin offer (`offer.md`). When `update` fails here, or an older program does not know it, say nothing and go on. When the owner asked for it, section 4 counts.

`<ask-marcel> update` and `update --now` start seven quiet days for the version that they give: run them only right before you tell the owner. `update --ask` starts none: only an answer does. `update --line` starts none, and gives its line one time a day.

## 2. In a run

Run `update --ask`. It looks by itself when no answer came today, and waits a few seconds at most. When `question` is `null`, or when the command fails, say nothing about it. Else its fields are in `question`. Ask: "A new version of Ask Marcel is ready: <newest>. You have <installed>. Do you want it?" Put no "(Recommended)" on an answer: the owner decides.

| Answer | Do |
|:---|:---|
| Yes | Give the `steps` as a numbered list, in the language of the owner. Do not change the address, the file name or the words in quotes. Then `update --later <newest>`: he can install it on another day. |
| Later | `update --later <newest>`. The question comes back after seven days. |
| Not this version | `update --skip <newest>` |
| Stop checking for updates | `update --off`. Tell the owner: "check for updates again" turns it on. |

An answer that the program could not keep: say so. The work of the run is done before this question, so with no answer nothing is open: run nothing, and the next run asks again.

## 3. After one question

Run `update`. When `isNewer` is true, add this line under the sources: "A new version of Ask Marcel is ready. Say "update Ask Marcel" if you want it." Ask nothing. The answers of section 2 count here too.

## 4. The owner asks for it

- **"Update Ask Marcel", "is there a new version?"**, with no zip: run `update --now`, also when an older version was skipped or the checks are off. It looks each time.
  - `isNewer` is true: give the `steps`. With `looked` false, say too that Ask Marcel could not look now, and that it knows this version since `checkedOn`.
  - `looked` is true, and `isNewer` is false: there is no newer one.
  - Both are false: say that Ask Marcel could not look now, and give `page`. Never say that the owner has the newest version. And with `checks` `off`, say that the checks are switched off.
  - The command fails: say that Ask Marcel could not look, and give <https://github.com/ask-marcel/ask-marcel/releases>.
- **"Stop checking for updates":** `update --off`. **"Check for updates again":** `update --on`.
- **With a zip:** `INSTALL.md`.
- **After the update**, each plugin stays on, also one that starts Ask Marcel. Only a change between the normal zip and the Bun zip turns that one off: show it and ask again (`plugins.md`, section 1). This is only on Windows, because the command must change there. One that is off all the same is in `waiting` of `plugins`, in `waitingPlugins` of `collect`, and in the plan. Name it. The owner says: "Ask Marcel, switch on the plugin <name>" (`plugins.md`, section 1).

When the owner asks what the check sends: once a day it reads one public file on GitHub, or a second time when the first one gave no answer. It also reads it each time that the owner asks for a new version. GitHub sees the internet address of the computer, as at a download. Nothing goes to the people who make Ask Marcel.

## 5. Before the old program goes

- **An agent puts a new version in its place** (`INSTALL.md`, case A, step 7). `<new>` holds the new folder, checked. With no old folder, do only steps 3 and 4. When no other old one was there, also no `ask-marcel-auto-chef/`, the install is new and ends with `first-steps.md`. With one: did the owner say yes to replace this version (`INSTALL.md`, step 6)? If not, ask now, with both versions, and wait. A yes to another question does not count.
  1. Run `background-job --hold` with the old program. It stops the background update of the copy, because Windows does not replace a program that runs. On `busy`, an update still runs: run the command again. On `no-job` (no background update is on), on "cannot have a job", or when an older program does not know the command, go on.
  2. Make `<new>/old/`, and move the old folder into it. If it cannot be moved, wait one minute and try again. If it still cannot, move back what was moved, and stop: the old version stays.
  3. Move `<new>/ask-marcel` into the skills folder. If this fails, remove only what this step put there, move the old folder back, and stop. Tell the owner that the old version is there again.
  4. Look that `SKILL.md`, `VERSION.json` and the program are in the new place. Then start the new program with `--version`, and with nothing else: it must print the number of its `VERSION.json` (a Bun zip: its whole command, `bun.md`). "Permission denied", or a Mac that blocks it, is no fault of the program: do the lines "Linux, Mac" and "Mac" of `INSTALL.md`, "Both cases", and start it one more time. When a file is missing, or the number still does not come, do as when step 3 fails: the version that worked until now is still in `<new>/old/`. Only then look at `ask-marcel-old/` beside the skills folder. Without a program in `ask-marcel-old/ask-marcel/bin/`, it is no old version and never counts as one. The same without `SKILL.md` or `VERSION.json` in `ask-marcel-old/ask-marcel/`. And the same when its program is cut or does not run: start it with `--version`, and with nothing else. It must print the number of its `VERSION.json`. Delete such a folder when it is empty or has only the file `KEEP`, else give it another name and tell the owner. If the new place is good and no `ask-marcel-old/` is there: move `<new>/old` there with this name, for the day when the new version does not work (section 6), and delete `<new>`. Is one there: keep it, because it made a full run and the version after it perhaps not. Tell the owner that the way back goes to this one, with its number. Delete only the file `KEEP` in it, and delete `<new>` with the old folder in it. Then delete each old `ask-marcel/` in another skills folder that has a yes. When an old folder was there, this was an update: say "run Ask Marcel" in a new session, and never open `first-steps.md`. Say too that the background update, when it was on, starts again at that run.
  - After a stop, first see that the old folder is in its place again. Then tell the owner the full path of `<new>`, and offer to delete it. Never delete it while the old version is in it.
  - After a stop, run `paths` with the old program. The first `paths` of the version that stays starts the background update again.
- **`ask-marcel-auto-chef/`, the old name of this skill,** in any skills folder. Ask a question of its own: "The skill has an old folder: <full path>. These scheduled tasks are of the old name: <names, none, or: I cannot see them>. Did you pause them, and shall I remove the folder?" Wait for the yes: the yes to the install does not count for it. With no yes, leave the folder and the tasks as they are, and say so. After it, remove only this folder. Change or delete no task by yourself: each one must say "run Ask Marcel phase 1", so ask for a yes for each change.
- **The owner wants to remove Ask Marcel:** `background.md`, section 5. The background update goes first: then no job of it stays on the computer.

## 6. The old version after an update

`ask-marcel-old/` beside the skills folder holds the version before the last update: one version, never two. In git, its name goes into `.gitignore`, after a yes.

Ask at the end of step 11, only when this run was a full run with its plan and `done` worked. Not in phase 1, and not when the file `KEEP` is in the folder. This run must also have reached Microsoft 365: `ok` of `<collect-file>` is true, and `changes` gave no `failedSources`. In that list, only the name `Mailbox` counts here: with only other names, such as one library that always fails, ask all the same. With no connection, `ok` can be true too, and the plan comes from the old copy: that proves nothing of the new version. Then ask nothing: a later run asks. "The new version <version> made a full run. Shall I delete the old version <version> in <full path>? It takes <size>." Options: "Yes, delete it (Recommended)", "No, keep it".

| Answer | Do |
|:---|:---|
| Yes | Delete only this folder. When Windows says that a file is in use, say so, and the next run asks again. |
| No | Write an empty file `KEEP` in the folder. Nobody asks again until the next update. |
| No answer | Nothing. The next full run asks again. |

**"Put the old version back", or the new version does not work:** `old-version.md`.
