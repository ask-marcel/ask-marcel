# The guide

[Ask Marcel](../README.md) · [Website](https://www.ask-marcel.com)

Marcel can make mistakes. Check each answer and each draft before you use it.

[What you need](#what-you-need) · [Which AI agent](#which-ai-agent) · [Install](#install) · [A warning](#your-computer-shows-a-warning) · [First question](#ask-a-first-question) · [First plan](#make-your-first-plan) · [Each day](#each-day) · [A new habit](#teach-him-a-habit) · [What he may change](#what-he-may-change) · [Problems](#problems)

## What you need

- **A computer:** Windows 10 or 11 (64-bit), a Mac with an Apple chip (M1 or newer, not Intel), or Linux (64-bit Intel or AMD, with a screen). A phone or a web page does not work.
- **A Microsoft 365 work account.** Marcel reads your own mailbox. He cannot read a shared mailbox.
- **An AI agent that can start programs on your computer.** Tried with Claude, Hermes and Kimi Code. For Claude, you need the Claude desktop app, with a paid plan that includes Claude Code. More: [Which AI agent](#which-ai-agent).
- **Microsoft Edge or Google Chrome.** Safari or Firefox alone is not enough. With neither, Marcel asks if he may download a browser of his own (about 300 MB). Nothing downloads before your yes.

**Ask your IT team first.** Marcel signs in as you, through the sign-in of Microsoft's own Teams and Microsoft 365 websites, so no new app is registered in your company. Some companies block this. If your company says no, do not install it.

**Know where your data goes.** Your AI agent sends the parts of your mail and files that it reads to the company behind its AI model. Marcel can read all that you can open, also private calendar events. He sends nothing to the people who make Ask Marcel. More: [What stays on your computer](your-data.md).

## Which AI agent

Marcel is made for any AI agent, not for one brand. He is a skill: a folder with instructions and a program, which your AI agent reads and starts. The agent must do four things, on your computer:

- read skills (folders with a file `SKILL.md`),
- start programs,
- read and write files in a folder that you choose,
- let these programs use the internet.

| Agent | What we know |
|:---|:---|
| Claude desktop app, **Code** tab with **Local** | We tried it. This guide shows its steps. |
| Hermes, Kimi Code | Used on Linux (Hermes) and on Windows (Kimi Code). Start the daily plan yourself there. |
| Codex | Not on our list yet. It blocks the internet for programs until you allow it. |
| Cowork, a web chat, a normal chat, a cloud agent | Does not work: Marcel's sign-in cannot open its window on your screen from there. |

Does your agent run its programs in a container or on another computer? Then it does not work: choose this computer in its settings. With an agent that is not Claude, start with one question, not with the daily plan.

**Keep the questions on.** Use no mode in which your agent decides without you, such as "Never Ask" in Kimi Code: Marcel's questions need your answer.

## Install

The steps should be the same in each AI agent. The names of the buttons are those of the Claude desktop app.

1. **Download** the zip for your computer from [www.ask-marcel.com](https://www.ask-marcel.com/#install). Do not unzip it. On a Mac, use Chrome or Edge, because Safari can unzip the file by itself.
2. **Check it.** Compare its fingerprint with the one on the release page: [how to verify a zip](releases.md#verify-a-release-zip).
3. **Make a new, empty folder**, for example "Marcel". Do not put it in OneDrive or in a shared folder: it will hold a copy of your mail. Use no folder that you got from someone else.
4. **Open that folder in your AI agent.** In the Claude desktop app: the **Code** tab, then **Local**.
5. **Drop the zip** into the message box, and write: "Install this skill." If the box does not take the zip, write where the file is.
6. Your agent looks for its own skills folder, and asks where to install. Choose "For all my projects". Your agent compares the fingerprint with the one on the release page. When it cannot, it asks you to compare, and it installs no zip that nobody compared. Then it tells you that the program has no signature yet, and goes on only after your yes. After a stop, it says where the unpacked folder is, and offers to delete it.
7. After a first install, your agent asks how you want to use Ask Marcel: only questions, or questions and the daily plan. Both work at any time, whatever you choose. Then open a **new session** in the same folder, and [ask a first question](#ask-a-first-question) or [make your first plan](#make-your-first-plan).

## Your computer shows a warning

The program has no signature yet, so your computer does not know who made it. **Go on only if the fingerprint was the same.**

| Computer | What you can see | What you can click |
|:---|:---|:---|
| Windows | "Windows protected your PC" | "More info", then "Run anyway" |
| Mac | A message that Apple cannot check the program | Close the message. Open System Settings, then Privacy & Security, and allow the program there. Or your agent asks if it may allow the program: say yes. |

The words can be different on your computer. If you cannot go on, stop and ask your IT team. Never turn off your virus protection.

**On a Mac,** each version is started and tested automatically. We have no report of a real sign-in yet, so start with one question. Does it work, or does it stop? [Tell us](https://github.com/ask-marcel/ask-marcel/issues).

## Ask a first question

Put real names in the place of Anna and the budget.

- "What is on my calendar today?"
- "Who is Anna's manager?"
- "What is the status of the budget?"

A browser window opens, and you sign in to Microsoft 365. Type your password only in that window, never in the chat. A good answer ends with a list "Sources". Your agent can ask before it starts a program: read the question, then decide.

## Make your first plan

Say **"first Ask Marcel run"**. Keep the computer on and the app open.

1. Marcel asks a few questions: your languages, and if he may make mail drafts.
2. He copies the last 3 days of your mail, calendar, tasks and chats to your folder. **This can take from some minutes to some hours**, and stops after 4 hours at the latest. The plan names what is not there yet, and the next runs ask for it again. You can do other work.
3. During the copy, he asks what each of your mail folders is for.
4. He writes the plan into your folder, in the file `ask-marcel-plan-<day>.md`. With many open points, it starts with one page for today, and the full plan stands below it. Look there too: Marcel can use only a deadline that he found in a mail, a chat or a file, and he can miss one or read it wrong.
5. At the end, he asks if you also want a copy of team spaces, files, OneNote notes or Planner plans. For a first try, choose nothing.
6. He asks if the copy may keep only the last 30 or 90 days. This deletes older notes of the copy on your computer. The originals at Microsoft stay. You can say "No limit".
7. At the very end, he asks if he may keep your copy up to date by himself: [the background update](background-update.md). You can say no: all the rest works without it. After a yes, he also asks if your daily plan shall be ready each morning.

## Each day

| You want | Say |
|:---|:---|
| Your plan | "Ask Marcel, make my plan for today" |
| To go on with a plan | "continue Ask Marcel" |
| An answer | Just ask: "Did we decide on the launch date?" |
| A reply | "Reply to Anna that I agree" |
| A new habit in your plan | "Ask Marcel, which plugins can I add?" ([more](#teach-him-a-habit)) |
| To sign in again | "Ask Marcel, sign in" |
| [A backup](your-data.md#make-a-backup) | "Ask Marcel, make a backup" |

- About once a day, a browser window can open to renew your sign-in, and it should close by itself. In a run with you, Marcel tells you just before. If that window asks for your password, sign in there. In a run with you, it waits 5 minutes. Type nothing in a window that you did not expect.
- On Windows, close the Word and Excel files of the copy before a run. An open file does not get its new version.
- A conversation with hundreds of very large automatic mails can take many updates. New mail comes first, and your plan tells you one time which conversation waits. Until it is complete, read it in Outlook.
- Correct him during the plan ("Shorter, please"), and he keeps the rule. He also compares his drafts with what you sent.
- Keep your own remarks in a file of your own, not in the notes of `.marcel/store`. Marcel can write a note there again.
- When you get a new team, group or Planner plan, Marcel asks one time, at the end of a plan, if it shall go into your copy. Without your yes, he copies nothing of it. He asks only about the kinds that you copy already. A new channel in a team that you copy, or a new library in a site that you copy, comes in by itself, and your plan names it in one line. His first look names nothing as new: he says only how many places are not in your copy. He looks about once a day, and that update can take some minutes longer.
- Plans and drafts need the app open and the computer awake.

## Teach him a habit

A plugin puts one more habit into your plan: a list, a check or a draft, when you need it. From version 1.1.0 on, Marcel brings ten of them: [see what each one does](https://www.ask-marcel.com/plugins).

- **Add one:** "Ask Marcel, add the plugin week-ahead". Your first plan of the week then shows what to prepare, what clashes and what is due.
- **Have one made for you:** ask your question, then say "Make a plugin for this". Marcel writes a short rule.
- You read the full text first, and it is on only after your yes. More: [Plugins](plugins.md).

## What he may change

- **He never sends.** He has no command that sends a mail, posts in Teams or invites a person. Replies wait in your Outlook drafts, and texts for Teams wait in a file.
- **He asks one time if he may make mail drafts.** After your yes, he makes them with no new question.
- **He asks before he changes tasks, puts drafts in your calendar or moves mails.** You see a list, and you say yes or no. The list names a task that he made before, when it has the same words and the same date. With other words or another date, he does not see it: look at the list first. After the changes, he makes the plan again, and it says what was done. The mail clean-up says "done" with the time, or for example "1 of 2 moves done".
- **He asks before he deletes something in Microsoft 365.** This is a rule for the AI, not a lock.
- If you let him give a Planner task to a colleague, Planner can tell that person.
- To read some files, he can put a copy in your OneDrive for a short time, then remove it. When that fails, the copy can stay in the folder `.ask-marcel-temp`: you can delete it.
- A calendar block for a private event says only that it is a draft preparation, never the subject.
- A [plugin](plugins.md) can start another program, which does not have these limits.

## Problems

| What you see | What to do |
|:---|:---|
| Your agent does not know Marcel | Open a new session in your Marcel folder. In the Claude desktop app: the **Code** tab, then **Local**. Still not? Then the skill can be in the wrong folder: ask your agent where it reads skills, drop the zip again, and name that folder when it asks where to install |
| Marcel has no internet | Your agent can block it for programs, as Codex does: allow it in the settings of the agent |
| Marcel cannot reach Microsoft 365, and on Windows your company gives its certificate with `NODE_EXTRA_CA_CERTS` | Keep that file in a folder with plain letters only. Ask Marcel cannot read it when the path has a letter such as é |
| Your plan says "Not in your copy yet" | Look in Outlook and Teams yourself, until the plan no longer says it. Does a line say that Marcel looked there live? Then you do not need to |
| He says that the file of your open points is damaged | He stops before he does any work, and does not repair the file. He says how many points he can still read, and asks: keep these, put a [backup](your-data.md#make-a-backup) back, or change nothing. He recommends one of them. He never deletes the damaged file. When points were lost, he looks again at the last 14 days of mail, your last plan, your open tasks and your drafts. A point that stands in none of them does not come back. Look at the points that he kept too: in rare cases, two of them can be mixed into one. Until you choose, he makes no plan, but a single question on your mail still gets its answer |
| He says that the file of your open points is gone | He makes no empty plan. He offers what he finds: the list of his last run, or a [backup](your-data.md#make-a-backup). He recommends one way on. With no list and no backup, he can start with an empty list and fill it from your last plan. A point that you closed after that list or plan can come back: tell him. A point that stands in none of them can stay lost. Until you choose, a single question on your mail still gets its answer |
| He says that you must sign in | Say "Ask Marcel, sign in" |
| The sign-in page refuses you | Your company can block it: ask your IT team |
| Something else | [Open an issue](https://github.com/ask-marcel/ask-marcel/issues). Everybody can read it: write no names, no mail addresses and no text from your mail, and look at a screenshot before you add it |

A security problem: [report it in private](../SECURITY.md). To stop using it: [Remove Ask Marcel](remove.md). A newer version: [New versions](new-versions.md).

What does it cost? Ask Marcel is free. Your AI agent can cost money: Claude needs a paid plan.
