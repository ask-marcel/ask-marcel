# The background update and the morning plan

Read this file at step 11 of a run with the owner, and when the owner speaks of the background update or of a plan that is ready in the morning.

With the background update, the computer of the owner keeps the copy of Microsoft 365 up to date by itself: mail, calendar, chats and tasks each 30 minutes, everything each 2 hours. It uses no AI, starts no plugin, changes nothing in Microsoft 365 and makes no plan. Each work folder has its own answer.

## 1. When to ask

At step 11, after the offers of the first run, when `collect` gave `ok: true`: run `background`. Ask the question of section 2 only when `state` is `never-asked` and `job` is not `not-possible`. Else say nothing.

Never ask in phase 1, after one question, or two times in a conversation. In a run with this question, leave the question on a newer version (`references/update.md`) for another day.

## 2. The question

The hours: from one hour before the working hours of `memory/profile.md` until their end, on the working days. With no working hours there, take Monday to Friday, 7:00 to 17:00. Both times are of one day, `00:00` to `23:59`.

Ask, with the hours of the owner: "Shall I keep your copy up to date in the background? Your computer then asks Microsoft every 30 minutes, Monday to Friday from 7:00 to 17:00. It uses no AI and changes nothing in Microsoft 365. About once a day a browser window opens and closes by itself." Options: "Yes (Recommended)", "No".

| Answer | Do |
|:---|:---|
| Yes | `background on --days mon-fri --from 07:00 --to 17:00`. Then say: "It is on. Say "Ask Marcel, pause the background update" or "switch it off" at any time." Then section 4. |
| No | `background off`: it keeps the no, so that nobody asks again. Say that "Ask Marcel, switch on the background update" works later. |
| No answer | Nothing. The question comes back in the next run. |

When `on` fails, say its reason in one line, and that all works as before. When the computer refused the job, run `background off` too: else each run asks again.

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

The scheduled task of section 4 is separate: after "switch it off" or "pause it", say that the morning plan still comes, when there is one.

## 4. The morning plan

Offer it right after a yes of section 2, and when the owner asks for it. Only when your harness can start a local scheduled task (`references/harnesses.md`), and `memory/profile.md` has no line "Morning plan:". Never in phase 1.

Its time: 30 minutes after the first background update, on the same days. Ask, with this time: "Shall your plan be ready in the morning? At 7:30 your AI app then prepares the plan and unsent mail drafts by itself. It sends nothing and asks nothing: your questions wait for you. It uses your AI subscription, also on a day when you don't read the plan. The app must be open and the computer awake." Options: "Yes (Recommended)", "No".

- **Yes:** make the task with sections 1 and 2 of `references/harnesses.md`. When a task for this work folder is there already, show it and make no second one. Write "Morning plan: 7:30, <date>" under "Tool notes" of `memory/profile.md`. Say: "When you come, say "continue Ask Marcel"."
- **No:** write "Morning plan: no, <date>" there. Only the owner brings it up again.

Never promise more than "ready when the app is open and the computer is awake".
