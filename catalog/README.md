# The catalogue of plugins

A plugin is a short text with a rule that Marcel follows when he makes the daily plan. This folder has the plugins that we offer to everybody. **None is on by itself.** The list is inside the program of each version from 1.1.0 on: "Ask Marcel, add the plugin week-ahead" shows the whole text, and asks for your yes.

| File | What it is |
|:---|:---|
| `<name>/plugin.md` | The whole text of the plugin. The user sees it before a yes |
| `<name>/card.json` | The card for the website |
| `categories.json` | The categories, in the order of the page |
| `index.json` | The list of all, for the program and for the website. A script makes it: never edit it by hand |

You miss one? [Tell us your idea](https://github.com/ask-marcel/ask-marcel/issues/new?template=plugin-idea.yml): we write the text.

## Change or add one

1. Make or change the two files of its folder. The format is in [`plugins.md`](../skills/ask-marcel/references/plugins.md).
2. In `packages/ask-marcel`, run `bun run scripts/build-catalog.ts`. It names each problem, or writes `index.json`.
3. Run `bun test scripts/catalog.test.ts`.

The check knows one form: the two lines `kind: rule` and `steps:`, then `## Rules` with one line for each rule, a Proof line, and at most one table in `## Map`. It allows plain letters and a few signs, and refuses an address, a link, HTML, a word of a command, and a name or a title that is too near another one. A new open place, for example `<city>`, needs a line in `packages/ask-marcel/scripts/catalog.ts`.

**The check cannot judge what a rule means.** A person reads each text and each card, somebody tries the text with an invented mailbox, and only then it lands.

Never put your own plugin here with real names, addresses or topics of your work: this repository is public.
