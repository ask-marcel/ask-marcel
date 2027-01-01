# The background update and the morning plan

With the background update, the computer of the owner keeps the copy of Microsoft 365 up to date by itself: mail, calendar, chats and To Do tasks each 30 minutes, everything, with Planner, each 2 hours. It uses no AI, starts no plugin, changes no mail, no event and no task, and makes no plan. For slides or an `.rtf` file in a new mail or group post, it puts a copy in the folder `.ask-marcel-temp` of the owner's OneDrive to make a PDF, then deletes it. When that delete fails, the copy can stay there. Each work folder has its own answer. The morning plan (section 4) is a second thing: it uses AI.

`<ask-marcel>` is the program of this skill: `one-question.md`, section 3, item 1, says where it is.

## 1. When to ask

At step 11, after the offers of the first run, when `collect` gave `ok: true`: run `background`. Ask the question of section 2 only when `state` is `never-asked` and `job` is not `not-possible`. Else say nothing.

Never ask in phase 1, after one question, or two times in a conversation. In a run with this question, leave the question on a newer version (`references/update.md`) for another day.

## 2. The question

The hours: from one hour before the working hours of `memory/profile.md` until their end, on the working days. With none there: Monday to Friday, 7:00 to 17:00. They never go over midnight.

Ask, with the hours of the owner: "Shall I keep your copy up to date in the background? It puts a job in the scheduler of your computer. The job stays when your AI app is closed. It asks Microsoft every 30 minutes, Monday to Friday from 7:00 to 17:00, while the computer is on and you are signed in to it. New mail, calendar, chats and To Do tasks come each time, Planner and the rest every 2 hours. It uses no AI, and it changes no mail, no event and no task. For slides in a mail, it puts a copy in your OneDrive for a short time. About once a day a browser window for the Microsoft sign-in can open by itself. It should close again by itself. It can ask for your password, and your phone can get a sign-in request. Do not type in a window and do not approve a request that you did not expect. When Microsoft asked for you, no other window opens by itself until you signed in. It switches itself off when nobody used Ask Marcel for 14 days. You can stop at any time: say "Ask Marcel, pause the background update" or "Ask Marcel, switch off the background update"." Options: "Yes (Recommended)", "No".

| Answer | Do |
|:---|:---|
| Yes | `background on --days <days> --from <from> --to <to>`, with the hours of the question. Then say: "It is on. You can pause it or switch it off at any time." Then section 4. |
| No | `background off`: it keeps the no, so that nobody asks again. Say only: "OK. "Ask Marcel, switch on the background update" works later." |
| No answer | Nothing. The question comes back in the next run. |

When `on` fails, run the same line one more time. When it fails again:

- Its message says "Your company can forbid such a job": the computer refused. Say so, and that all works as before. Run `background off`, so that no run asks again. "Ask Marcel, switch on the background update" tries it again later.
- Another reason: say it in one line. Never run `background off`: the question comes back in the next run.

## 3. The words of the owner

Use only `paths` and `background`, with the work folder of the owner as `--workspace`. When this folder has no `.marcel/`, ask for the work folder. The order of the owner is the yes: ask no second time. Never run `background --tick` or `background-job` for these words.

| The owner says | Do |
|:---|:---|
| "Switch it on", "go on" | `background on`: it takes the hours from before and ends a pause. The first time it fails and asks for the hours, as expected: run it with those of section 2, and tell the owner the hours, and what the question says of the browser window. |
| Other days or hours | `background on` with all three: `--days` (`mon-fri`, `mon,wed`), `--from`, `--to`. |
| "Pause it until Monday" | `background pause --until <YYYY-MM-DD>`: the day on which it goes on, after today. With no day, ask until when: "tomorrow (Recommended)" or "next week". |
| "Switch off the background update" | `background off`. |
| "Switch it off", "stop it", and nothing before says what "it" is | Look at `background` and at the line "Morning plan:" (section 4). One of the two is on: that one. Both: ask "The background update, the morning plan, or both?" None: say that both are off. |
| "Is it on?", "when was the last update?" | `background`. |

After each command, say in one or two sentences what its answer shows, with each time in its `zone`:

- `state`: `running`, `waiting` (on, the next start comes within 30 minutes), `outside-hours` (on, the next start comes at the next `from`), `paused` (until `pausedUntil`), `off` or `never-asked`.
- `lastGood`: the last update that worked, or `null` with none yet. When `stopped` is there, give this sentence: it says why, and what the owner can do.
- `skipped`: starts of the last day with no update, each with its reason.
- `job` says something only when it is `missing`: nothing starts the update. Offer to switch it on again. `not-possible`: this computer cannot have it.

When a command fails, say its reason. Never run `background off` for a failed "switch it on" here.

**It switched itself off.** `paths` gives `background`, and the status gives `restedAt`: nobody used Ask Marcel for 14 days. Never tell it in phase 1. With the owner, after his answer or at step 11, first run `background off`: it notes that he knows. Then ask: "Your background update switched itself off, because you did not use Ask Marcel for 14 days. Shall it be on again, with the same days and hours?" Options: "Yes (Recommended)", "No". On a yes: `background on`. Else nothing, and do not ask again.

When the owner asks if this was tested, say: it ran for one day on Linux with version 1.0.0, and the set-up and a first update worked on one Windows computer. We have no report from a Mac, and none of the window that opens by itself. When the window stays open or disturbs him, offer to pause the update or to switch it off.

On Linux, nothing starts before the owner signs in to the computer. `loginctl enable-linger` changes that, also for his other jobs: offer it, and run it only after his yes.

Offer no morning plan here. It is separate: after "switch it off" or "pause it", say that it still comes, when `memory/profile.md` has its time.

## 4. The morning plan

The line "Morning plan:" under "Tool notes" of `memory/profile.md` keeps the answer of the owner.

**Offer it** right after a yes of section 2, only when this line is not there and your harness can start a local scheduled task (`references/harnesses.md`). Never in phase 1. The time: 30 minutes after the first background update, on the same days. Ask, with this time: "Shall your plan be ready in the morning? At <time> your AI app then prepares the plan and unsent mail drafts by itself. It sends nothing and asks nothing: your questions wait for you. It uses your AI subscription, also on a day when you don't read the plan. The app must be open and the computer awake." Options: "Yes (Recommended)", "No".

**When the owner asks for it**, his order counts, also after a "no" and with no background update. When he gave no time, ask for one. The days: those of the background update, else the working days, and tell him which. First say what the question above says about the subscription and the app, then make the task. When your harness cannot start a local task, say so.

| The owner says | Do |
|:---|:---|
| Yes, or "a plan each morning" | Look for a local task of this work folder first, also one that is switched off. One is there: make no second one, but give it the time that the owner wants, and switch it on. In the same message, give him the two steps of `references/harnesses.md`, section 2 ("Accept edits", "Run now"), for the case that he did not do them: without them it can stop at its first file. None: make it with section 1 of `references/harnesses.md`, and what that file says of your app. Then write "Morning plan: <time>, <date>" and say: "When you come, say "continue Ask Marcel"." |
| No | Write "Morning plan: no, <date>". Only the owner brings it up again. |
| "Make it at 8" | The same row: with no task, make one. |
| "Stop the morning plan" | Switch this task off, and write "Morning plan: no, <date>". When the background update is on, say that it stays on. |

One line only: a new answer replaces the old one, and only after the task is really made, changed or off. When you cannot change the task or switch it on, tell the owner where he does it in his AI app, and write the line when he says that it is done.

Never promise more than "ready when the app is open and the computer is awake".

## 5. Sign in, or remove Ask Marcel

**"Ask Marcel, sign in":** say "A browser window should open now. Type your password there, never here. If none opens, I tell you what to do." Run `<ask-marcel> tool ask-marcel-office-auth login --renew` as a background command, and wait for its end. With `browser_missing`, or on a computer with no screen: `browser.md`. Then run `background`: when it gives `stopped`, run `background on`, and the next update comes within 30 minutes, inside the chosen hours.

**"Remove Ask Marcel"** or "uninstall": keep this order, because without the program nothing can switch off the update, and a program outside the skill folder goes on reading the mail:

1. **Ask first.** Say what goes and what stays (the last line), and ask for one yes. Until then, only read: the background update must go on after a "no".
2. The work folders are in `folders` of `background-job.json`, in `%LOCALAPPDATA%\ask-marcel` (Windows) or `~/.local/share/ask-marcel`. Run `background off --workspace <folder>` for each one that is still there. Skip a folder that was deleted: the command would make it again. Wait until `state` is `off`, not `running`.
3. Switch off each scheduled task that says "run Ask Marcel phase 1".
4. Look if the job is gone. If not, delete it:
   - Windows, in PowerShell: `Unregister-ScheduledTask -TaskName ("Ask Marcel background update " + [Security.Principal.WindowsIdentity]::GetCurrent().User.Value) -Confirm:$false`. The name ends with the id of the user: another user can have a job too. No such task: it is gone. In Git Bash, put the command in single quotes after `powershell -NoProfile -Command`.
   - Linux: `systemctl --user disable --now ask-marcel-background.timer`, then the files `ask-marcel-background.timer` and `.service` in `~/.config/systemd/user/`.
   - Mac: `launchctl bootout gui/$(id -u)/com.ask-marcel.background`, then `~/Library/LaunchAgents/com.ask-marcel.background.plist`.
5. `<ask-marcel> tool ask-marcel-office-auth logout` ends the sign-in on this computer.
6. Delete the skill folder `ask-marcel` in each skills folder, `ask-marcel-old/` beside it and each `ask-marcel-aside*/`, then the folder of step 2 with the programs. Is anything but `ask-marcel/` in an `ask-marcel-aside*/`? Leave that folder, and name it.

What stays: the work folder, with the plans and the copy of the mail in `.marcel/`, and `~/.ask-marcel/`. Never delete them yourself: name them, and the owner decides.
