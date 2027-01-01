# Plugins

[Ask Marcel](../README.md) · [Guide](guide.md)

A plugin teaches Marcel something for your daily plan: a short text file with a rule, a new source or a research tool. You do not need one: a plan works with no plugin.

## Add one of ours

From version 1.1.0 on, Marcel brings ten plugins. Say the sentence in your work folder:

```text
Ask Marcel, add the plugin week-ahead
```

He shows you the full text, and it is on only after your yes. Nothing is downloaded, and each one is a rule: it starts no program and sends nothing.

| For | Name | What you get |
|:---|:---|:---|
| Your week | `week-ahead` | Your first plan of the week shows what to prepare, what clashes and what is due |
| Your week | `status-mail` | Your weekly status mail is ready as a draft |
| Your meetings | `one-to-one` | What you and the other person promised, before you meet |
| Your meetings | `agenda-check` | You see which meetings have no agenda |
| Your requests | `approvals` | All that waits for your yes, in one list |
| Your requests | `customers-first` | The questions of your important customers come first |
| Your requests | `delegate` | Requests for a colleague come with a hand-over mail as a draft |
| Away | `before-leave` | What to finish, to hand over and to leave before your holiday |
| Away | `back-from-leave` | What still needs you after your holiday |
| Away | `travel-day` | Tickets, hotel and addresses of a trip in one table |

- Start with two or three. Each one makes the plan a little longer.
- In a long plan, look below the first page too: what a plugin adds can stand only in the full plan.
- "Ask Marcel, which plugins can I add?" gives the list in the chat.
- `customers-first` and `delegate` need facts of yours: Marcel asks for them first, and your list stays when a new version has a new text.
- A plugin is a rule, not a lock: an AI can misread it. So read the text before your yes. The texts are in [`catalog/`](../catalog).
- **You miss one?** [Tell us your idea](https://github.com/ask-marcel/ask-marcel/issues/new?template=plugin-idea.yml). Everybody can read it, so write no names and nothing from your company.

## Marcel can write one for you

You do not have to know this page. Ask for something that will come back, and Marcel can offer to put it in each plan:

> **You:** Which orders of Northwind and Contoso are late? I need this every Monday.
> **Marcel:** Three orders are late: ... Shall I put this in your plan every Monday from now on? I can build a small plugin for it.

- He answers your question first, and offers one time in a conversation. A "no" is remembered.
- He shows what your plan would say today, and the full text of the plugin. It is on only after your yes to that text.
- It works when you make a plan, not at a fixed hour.
- For a short wish ("never write Dear to Kim") he needs no plugin: he keeps it in his memory.
- He writes only rules. A rule cannot start a program, send something or take away one of your questions.

Say "make a plugin for this", "which plugins do I have?", "change", "switch off" or "remove" and the name, at any time. In your AI agent, begin with "Ask Marcel", because some agents have plugins of their own.

## Write one yourself

**Take plugins only from people you trust.** A plugin can start another program, and that program does not have the limits of Ask Marcel. A plugin is off until you say yes. After a change in its file, it waits for a new yes. When you say no, Marcel does not ask again until the file changes. You can still say yes later.

A source plugin has three parts:

| Part | What it does | Who uses it | Where it is in the file |
|:---|:---|:---|:---|
| Collect | Gets the new data of the source | `collect` (kind `script`), or the main run (kind `agent`) | `run` and `output`, or `## Collect` |
| Read | Tells the triage how to read that data | The triage | `## Read` and `## Rules` |
| Research | Gives the researcher read-only commands | The researcher | `## Research` |

A rule plugin (`kind: rule`) names the steps of the plan that it changes, and gives its rules. It starts no program.

A slow plugin can rest for some hours, or run side by side with others:

- **A plugin that rests shows older data.** Do not let it rest when some hours matter, for example for alerts.
- **Two plugins that use the same website or sign-in must not run side by side**, or the website can refuse one of them. Give both the same word: [how](../skills/ask-marcel/references/slow-plugins.md). Marcel cannot see what a plugin uses, so look at the first runs after such a change.

The complete guide has the front matter, the problems and their causes, and one sample of each kind: [`skills/ask-marcel/references/plugins.md`](../skills/ask-marcel/references/plugins.md). A test of the package runs each sample of the guide through the real parser.
