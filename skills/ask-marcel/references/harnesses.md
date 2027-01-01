# Harnesses: scheduled runs and helper agents

Read this file before you make or change a scheduled run, when the owner asks why a run did not start, when a helper agent stops early (section 4), and for an install in an agent that you do not know (section 5).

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

**The Codex app** has automations. By its documentation, the app must run and the computer must be on. The automation must be allowed to write files and to use the network. What happens after a missed start is not documented: tell the owner. No report yet (section 3).

**Codex blocks the network** for the programs that it starts, until the owner allows it ("Agent approvals & security", learn.chatgpt.com, read on 29 December 2026). When each source fails with no network there, say this first. The owner changes the setting, not you.

**Hermes Agent and Kimi Code** read skill folders with a `SKILL.md`. One person tried Ask Marcel in both, in a first short use, but no scheduled run (section 3). From their documentation (hermesagent.com/docs and www.kimi.com/code/docs/, read on 29 December 2026 in their public repositories):

| Fact | Source | What the run does with it |
|:---|:---|:---|
| Hermes finds skills in `~/.hermes/skills/`, on Windows in `%LOCALAPPDATA%\hermes\skills\`. `HERMES_HOME` can move it. It reads `~/.agents/skills/` only when `external_dirs` names it, and the skills of a project only after the owner trusts that project. | "Skills System", "Windows (Native) Guide" | Install in its own folder. A new skill works in a new session. |
| Hermes can run its commands on this computer (`terminal.backend: local`), in a container or on another computer. | "Configuration" | Only `local` works: the sign-in needs the screen, and the store is on this computer. |
| Hermes ends a command after 180 seconds, when no other time is set. | "Configuration" | Start `collect` and `store-setup` as background commands. |
| A job of Hermes runs only while its gateway runs. It starts in no work folder, unless the job names one (`--workdir`). | "Scheduled Tasks (Cron)" | Name `<workspace>` as the folder, and the skill. Tell the owner about the gateway. |
| In a job, Hermes refuses a command that it calls dangerous, because nobody can answer. | "Security" | Do one run of the job with the owner there. Never ask him to switch the check off. |
| Kimi Code finds skills in `~/.agents/skills/` and `~/.kimi-code/skills/`, also on Windows. `KIMI_CODE_HOME` moves the second one. | "Agent Skills", "Data locations" | Install in one of them only. |
| Kimi Code asks before it writes a file or starts a program. "Approve for this session" ends with the session. | "Interaction and input" | Tell the owner. Use no mode in which the agent decides without him, such as "Never Ask": the questions of Ask Marcel need his answer. |
| A scheduled task of Kimi Code belongs to one session, and ends after 7 days. After sleep it starts one time. | "Built-in tools" | Do not offer a daily plan with it. Do each run with the owner. |
| A command of Kimi Code that takes longer than its limit (60 seconds) goes on in the background. | "Built-in tools" | Wait for its end. Do not start it again. |

## 3. What was tried

| Harness | System | What | Result |
|:---|:---|:---|:---|
| Claude desktop app | Windows | With a trial build before 1.0.0, 28 December 2026: the install, the sign-in, a first copy of 3 days, the job of the background update | Worked, with no warning of Windows. The next morning, an update of the copy had ended well |
| Claude desktop app | Windows | A scheduled run: the start of the program, a console window, the app closed, a run after sleep | Not tried yet |
| Hermes Agent | Linux | 29 December 2026: a first short use by one person | Worked, with no problem |
| Kimi Code | Windows | 29 December 2026: a first short use by one person | Worked, with no problem |
| Hermes Agent, Kimi Code | All | A scheduled run | Not tried yet |
| Codex | All | Everything | Not tried yet |
| Any agent | Mac | A real sign-in | No report yet |
| Any agent | All | A real sign-in with the zip for Bun | No report yet |

For a harness that is not in this table, tell the owner that it is not on the list, and do one interactive run first.

## 4. A helper agent stops early

Read the files it wrote in `<run>` and compare the Drafts folder with its task list. Give only the missing items to a new helper agent. Do not start the same brief again on the same drafts.

## 5. An install in any agent

Ask Marcel works in each AI agent that can do these four things on the computer of the owner:

- read a skill folder with a `SKILL.md`,
- start a program,
- read and write files in `<workspace>`,
- let that program use the internet, and open a browser window for the sign-in.

**When one is missing**, install nothing. Say which one, for example: "I cannot start programs on this computer, so Ask Marcel does not work here. Use an AI agent that can, or switch it on in my settings." The owner changes a setting, not you. A web chat, an agent in the cloud and one in a container cannot do it.

**The user skills folder** is the one that the documentation or the settings of your agent name. Look there, not in your memory. With no answer there, ask the owner for the folder of another skill that works. `~/.agents/skills/` is right only for an agent that reads it, for example Codex, OpenCode, Goose, Amp, GitHub Copilot, Gemini CLI and Kimi Code. A folder that no agent reads gives no error: the skill is just not there.

**In a project folder** that is a git repository, add `bin/` to `.gitignore` after a yes: nobody wants the program in the commits.

**After the install**, the new session shows if the folder is right: the agent must name the skill `ask-marcel` when the owner asks for its skills. Some agents find it only after a restart. If it is still not there, look for the right folder again. Move the skill there after a yes, and leave no second copy.
