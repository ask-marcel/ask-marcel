<h1 align="center">Ask Marcel</h1>

<h2 align="center">You own the decisions.<br>Marcel owns the execution.</h2>

Marcel is an AI teammate for people who work in Microsoft 365. He reads your Outlook, Teams and files, and prepares your replies, meetings and daily plan. You check his work, and you press send.

Ask Marcel is an add-on (a "skill") for AI agents that can start programs on your computer, like Claude, Hermes or Kimi Code. It is free and open source.

<p align="center"><b><a href="https://www.ask-marcel.com">Website</a> · <a href="https://www.ask-marcel.com/#install">Download</a> · <a href="docs/guide.md">Guide</a> · <a href="https://www.ask-marcel.com/#faq">Questions</a></b></p>

<p align="center">
<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/chat-dark.png">
  <img src="docs/images/chat-light.png" width="720" alt="A chat with Marcel. You ask: What did I miss from Anna this week? Marcel answers: Two updates on the Q3 budget. The deadline moved to Friday, and your Thursday is free. You say: Ask her for the final numbers. Marcel: Your draft is in Outlook. You press send.">
</picture>
<br><sub>An invented example, shortened.</sub>
</p>

## Start in three steps

**You need** a Microsoft 365 work account, an AI agent that can start programs on your computer, and Edge or Chrome. It works on Windows, on a Mac with an Apple chip, and on Linux.

**Which agent?** Tried with Claude, Hermes and Kimi Code. For Claude, you need the [Claude desktop app](https://claude.com/download) with a paid plan. In Hermes and Kimi Code, it was a first short use by one person. Cowork, web chats and cloud agents do not work. [What an agent needs](docs/guide.md#which-ai-agent)

1. **Download** the zip for your computer from **[www.ask-marcel.com](https://www.ask-marcel.com/#install)**. Do not unzip it.
2. **Drop it into your AI agent.** Open a new, empty folder that is not in OneDrive. In the Claude desktop app: the **Code** tab (you write no code there), then **Local** (this computer), then the folder. Drop the zip into the message box and write:

   ```text
   Install this skill.
   ```

3. **Say hello to your work.** Start a new session (a new conversation) in the same folder and ask a first question. A browser window opens, and you sign in to Microsoft there, never in the chat.

   ```text
   What is on my calendar today?
   ```

   Do you want the daily plan too? Then write the line below, now or on another day. The first copy of your mail can take from some minutes to some hours: you can do other work.

   ```text
   first Ask Marcel run
   ```

You need no GitHub account. The [guide](docs/guide.md) shows each step.

> **Before you install:** ask your IT team, because some companies block it. The program is not signed yet: it has no digital stamp that says who made it, so your computer can show a warning. [What to do then](docs/guide.md#your-computer-shows-a-warning). On a Mac, you are one of the first: we have not tried the sign-in on a real Mac yet.

## What he does

| You say | You get |
|:---|:---|
| "What did I miss from Anna this week?" | A short answer, with its sources |
| "Reply to Anna that I agree" | A reply in your Outlook drafts, not sent |
| "Ask Marcel, make my plan for today" | One plan: what to do now, your decisions, your meetings, and who owes you an answer |
| "Ask Marcel, add the plugin week-ahead" | A new habit: your first plan of the week shows what to prepare, what clashes and what is due |
| "Ask Marcel, make a backup" | One zip with what Microsoft 365 does not hold: your open items, his memory, your plugins and your notes in the newest plan. [It has no password](docs/your-data.md#make-a-backup) |

**Ten habits are ready to add**, for your week, your meetings, your requests and your holidays: [see the plugins](https://www.ask-marcel.com/plugins). You read the full text first, and each one is on only after your yes.

Correct him, and he learns how you write. He can make mistakes, so check each draft.

## What he never does

- **He never presses send.** No command of his sends a mail, posts in Teams or invites a person.
- **He waits for your yes.** Changes, such as mail drafts, calendar drafts and tasks, start switched off. You say yes to each kind, and he asks again before he deletes something.
- **He sends nothing to us.** We have no server and receive nothing. But your AI agent sends the parts of your mail and files that a task needs to the company behind its AI model, under your plan with them. For Claude, that is Anthropic.

He signs in as you, and he keeps a copy of your mail on your computer. Read [what stays on your computer](docs/your-data.md) before you start.

## Remove Ask Marcel

Say **"Remove Ask Marcel"** to your AI agent, before you delete a folder. Did you delete the skill folder already? If you said yes to the [background update](docs/background-update.md), your computer can still run it: [stop it by hand, with this table](docs/remove.md#stop-the-background-update-by-hand).

## More to read

| For you | Only for developers |
|:---|:---|
| [Guide](docs/guide.md): install, first day, problems | [Other ways to install](docs/other-installs.md), not ready yet |
| [Plugins](docs/plugins.md): teach him one more habit | [Releases, and how to verify a zip](docs/releases.md) |
| [What stays on your computer](docs/your-data.md) | [Build from the source](docs/build.md) |
| [The background update](docs/background-update.md) | [The catalogue of plugins](catalog/README.md) |
| [New versions](docs/new-versions.md) | [Run it with Bun](docs/run-with-bun.md), with no compiled program |

## The family

| Project | For whom | What it is |
|:---|:---|:---|
| **ask-marcel** (this one) | Everybody: start here | The teammate who prepares your Microsoft 365 work. |
| [ask-marcel-office-cli](https://github.com/ask-marcel/ask-marcel-office-cli) | Developers of AI agents | Microsoft 365 on the command line, for AI agents. |
| [ask-marcel-office-sync](https://github.com/ask-marcel/ask-marcel-office-sync) | Developers, power users | Your Microsoft 365 as Markdown files, on your computer. |
| [ask-marcel-landing-page](https://github.com/ask-marcel/ask-marcel-landing-page) | Contributors | The website www.ask-marcel.com. |
| [ask-marcel-studio](https://github.com/ask-marcel/ask-marcel-studio) | Developers | A desktop app of his own for Marcel. Early work, not released yet. |

## Help, safety, license

- A question or a fault: [open an issue](https://github.com/ask-marcel/ask-marcel/issues). Everybody can read it, so write no names and no text from your mail.
- A security problem: [report it in private](SECURITY.md).
- License: [MIT](LICENSE), so it is free to use, also at work. Ask Marcel is an independent project, not a product of Microsoft or Anthropic.
