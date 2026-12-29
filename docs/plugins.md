# Plugins

[Ask Marcel](../README.md) · [Guide](guide.md)

A plugin is one markdown file that adds a source, a research tool or a rule to the daily run, with no change to the skill. A full run works with no plugin.

**Take plugins only from people you trust.** A plugin can start another program, and that program does not have the limits of Ask Marcel. A plugin is off until you say yes. After a change in its file, it waits for a new yes.

A source plugin has three parts:

| Part | What it does | Who uses it | Where it is in the file |
|:---|:---|:---|:---|
| Collect | Gets the new data of the source | `collect` (kind `script`), or the main run (kind `agent`) | `run` and `output`, or `## Collect` |
| Read | Tells the triage how to read that data | The triage | `## Read` and `## Rules` |
| Research | Gives the researcher read-only commands | The researcher | `## Research` |

A rule plugin (`kind: rule`, planned) gives rules and a map to the helper agents.

The complete guide has the front matter, the problems and their causes, and one sample of each kind: [`skills/ask-marcel/references/plugins.md`](../skills/ask-marcel/references/plugins.md). A test of the package runs each sample of the guide through the real parser.
