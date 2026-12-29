# Harnesses: scheduled runs and helper agents

Read this file before you make or change a scheduled run, when the owner asks why a run did not start, and when a helper agent stops early (section 4).

## 1. What a scheduled run needs

A scheduled run needs the program, the store, the work folder and the sign-in of the owner. They are on the owner's computer only. Thus:

- The task must run on this computer, in `<workspace>`. Never make a cloud task for Ask Marcel: it has none of them.
- The instruction of the task is "run Ask Marcel phase 1", with nothing more. Phase 1 asks nothing and writes nothing in Microsoft 365 except unsent mail drafts (`INSTRUCTIONS.md`, "Two phases").
- The first start is always with the owner.
- A task that says "run auto-chef phase 1" is from before the change of the name (auto-chef is the old name of this skill). It does not start this skill. Tell the owner to change its sentence to "run Ask Marcel phase 1". Change no task by yourself.

## 2. The Claude desktop app

From its documentation ("Schedule recurring tasks in Claude Code Desktop", read on 22 December 2026):

| Fact | What the run does with it |
|:---|:---|
| The app has local tasks and cloud tasks. | Make a local task: "Only on this computer", with `<workspace>` as its folder. |
| A local task runs only while the app is open and the computer is awake. | Tell the owner. Never say that a run comes "also when the computer is off". |
| When the app opens or the computer wakes, one run starts for the last time that it missed, but only for a time in the last seven days. | Phase 1 can start late in the day. That is correct: it reads all changes after the cursor. After more than seven days, no run starts by itself: tell the owner to start one. |
| A permission prompt stops the run until a person answers it. | Phase 1 starts programs and writes many files. Do both steps below the table. |
| "Always allow" is kept for the later runs of the task, but for a file edit it holds for that session only. | Set the permission mode of the task to "Accept edits". Without it, each run can stop at its first file. |

After you make the task:

1. Ask the owner to set the permission mode of the task to "Accept edits". The run can then write files in `<workspace>` with no prompt. Say this to the owner first: it is their choice.
2. Ask the owner to click "Run now" one time, but only when no run is open in `<workspace>`: after the end of this one, best when new mail is there, because a run with nothing new asks for little. Ask him to stay at the computer, and to answer each prompt with "always allow": for the ask-marcel program, and for each other command that the run starts. Prompts that the owner does not want to allow for each run get a no.
3. Tell the owner that the app promises to skip most prompts, not all. Look at the first runs on the schedule: a run that waits for an answer has a prompt that needs step 2 again.

**The Codex app** has automations. By its documentation, the app must run and the computer must be on. The automation must be allowed to write files and to use the network. What happens after a missed start is not documented: tell the owner. Nobody tried it yet (section 3).

## 3. What was tried

| Harness | System | A scheduled run | Result |
|:---|:---|:---|:---|
| Claude desktop app | Windows 11 | The start of the program, a console window, the app closed, a run after sleep | Not tried yet |

For a harness that is not in this table, tell the owner that nobody tried it, and do one interactive run first.

## 4. A helper agent stops early

Read the files it wrote in `<run>` and compare the Drafts folder with its task list. Give only the missing items to a new helper agent. Do not start the same brief again on the same drafts.
