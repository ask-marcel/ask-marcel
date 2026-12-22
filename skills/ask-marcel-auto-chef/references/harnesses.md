# Harnesses: scheduled runs

Read this file before you make or change a scheduled run, and when the owner asks why a run did not start.

## 1. What a scheduled run needs

A scheduled run needs the program, the store, the work folder and the sign-in of the owner. They are on the owner's computer only. Thus:

- The task must run on this computer, in `<workspace>`. Never make a cloud task for auto-chef: it has none of them.
- The instruction of the task is "run auto-chef phase 1", with nothing more. Phase 1 asks nothing and writes nothing in Microsoft 365 except unsent mail drafts (`INSTRUCTIONS.md`, "Two phases").
- The first start is always with the owner.

## 2. The Claude desktop app

From its documentation ("Schedule recurring tasks in Claude Code Desktop", read on 22 December 2026):

| Fact | What the run does with it |
|:---|:---|
| The app has local tasks and cloud tasks. | Make a local task: "Only on this computer", with `<workspace>` as its folder. |
| A local task runs only while the app is open and the computer is awake. | Tell the owner. Never say that a run comes "also when the computer is off". |
| When the app opens or the computer wakes, one run starts for the last time that it missed. | Phase 1 can start late in the day. That is correct: it reads all changes after the cursor. |
| A permission prompt stops the run until a person answers it. | After you make the task, ask the owner to click "Run now" and to answer "always allow" for the auto-chef program. |

## 3. What was tried

| Harness | System | A scheduled run | Result |
|:---|:---|:---|:---|
| Claude desktop app | Windows 11 | The start of the program, a console window, the app closed, a run after sleep | Not tried yet |

For a harness that is not in this table, tell the owner that nobody tried it, and do one interactive run first.
