# The background update and the morning plan

With the background update, the computer of the owner keeps the copy of Microsoft 365 up to date by itself: mail, calendar, chats and tasks each 30 minutes, everything each 2 hours. It uses no AI, starts no plugin, changes nothing in Microsoft 365 and makes no plan. Each work folder has its own answer. The morning plan (section 4) is a second thing: it uses AI.

## 1. When to ask

At step 11, after the offers of the first run, when `collect` gave `ok: true`: run `background`. Ask the question of section 2 only when `state` is `never-asked` and `job` is not `not-possible`. Else say nothing.

Never ask in phase 1, after one question, or two times in a conversation. In a run with this question, leave the question on a newer version (`references/update.md`) for another day.

## 2. The question

The hours: from one hour before the working hours of `memory/profile.md` until their end, on the working days. With none there: Monday to Friday, 7:00 to 17:00. They never go over midnight.

Ask, with the hours of the owner: "Shall I keep your copy up to date in the background? Your computer then asks Microsoft every 30 minutes, Monday to Friday from 7:00 to 17:00. It uses no AI and changes nothing in Microsoft 365. About once a day a browser window opens and closes by itself." Options: "Yes (Recommended)", "No".

| Answer | Do |
|:---|:---|
| Yes | `background on --days mon-fri --from 07:00 --to 17:00`. Then say: "It is on. Say "Ask Marcel, pause the background update" or "switch it off" at any time." Then section 4. |
| No | `background off`: it keeps the no, so that nobody asks again. Say that "Ask Marcel, switch on the background update" works later. |
| No answer | Nothing. The question comes back in the next run. |

When `on` fails, run the same line one more time. When it fails again:

- Its message says "Your company can forbid such a job": the computer refused. Say so, and that all works as before. Run `background off`, so that no run asks again. "Ask Marcel, switch on the background update" tries it again later.
- Another reason: say it in one line. Never run `background off`: the question comes back in the next run.

## 3. The words of the owner

Use only `paths` and `background`, with the work folder of the owner as `--workspace`. When this folder has no `.marcel/`, ask for the work folder. The order of the owner is the yes: ask no second time. Never run `background --tick` or `background-job` for these words.

| The owner says | Do |
|:---|:---|
| "Switch it on", "go on" | `background on`: it takes the hours from before and ends a pause. When it asks for the hours, give those of section 2, and tell the owner the hours and the browser window. |
| Other days or hours | `background on` with all three: `--days` (`mon-fri`, `mon,wed`), `--from`, `--to`. |
| "Pause it until Monday" | `background pause --until <YYYY-MM-DD>`: the day on which it goes on, after today. With no day, ask until when: "tomorrow (Recommended)" or "next week". |
| "Switch it off" | `background off`. |
| "Is it on?", "when was the last update?" | `background`. |

After each command, say in one or two sentences what its answer shows, with each time in its `zone`:

- `state`: `running`, `waiting` (on, the next start comes within 30 minutes), `outside-hours`, `paused` (until `pausedUntil`), `off` or `never-asked`.
- `lastGood`: the last update that worked. When `stopped` is there, give this sentence: it says why, and what the owner can do.
- `job` is `missing`: nothing starts the update. Offer to switch it on again. `not-possible`: this computer cannot have it.

When a command fails, say its reason. Never run `background off` for a failed "switch it on" here.

The morning plan is separate: after "switch it off" or "pause it", say that it still comes, when `memory/profile.md` has its time.

## 4. The morning plan

The line "Morning plan:" under "Tool notes" of `memory/profile.md` keeps the answer of the owner.

**Offer it** right after a yes of section 2, only when this line is not there and your harness can start a local scheduled task (`references/harnesses.md`). Never in phase 1. The time: 30 minutes after the first background update, on the same days. Ask, with this time: "Shall your plan be ready in the morning? At 7:30 your AI app then prepares the plan and unsent mail drafts by itself. It sends nothing and asks nothing: your questions wait for you. It uses your AI subscription, also on a day when you don't read the plan. The app must be open and the computer awake." Options: "Yes (Recommended)", "No".

**When the owner asks for it**, his order counts, also after a "no" and with no background update. When he gave no time, ask for one. Say what the question above says about the subscription and the app. When your harness cannot start a local task, say so.

| The owner says | Do |
|:---|:---|
| Yes, or "a plan each morning" | Look for a local task of this work folder first. One is there: show it, make no second one, and write its time. None: make it with sections 1 and 2 of `references/harnesses.md`. Then write "Morning plan: 7:30, <date>" and say: "When you come, say "continue Ask Marcel"." |
| No | Write "Morning plan: no, <date>". Only the owner brings it up again. |
| "Make it at 8" | Change the time of this task, and write the new time. |
| "Stop the morning plan" | Switch this task off, and write "Morning plan: no, <date>". |

One line only: a new answer replaces the old one, and only after the task is really made, changed or off. When you cannot change the task, tell the owner where he does it in his AI app.

Never promise more than "ready when the app is open and the computer is awake".
