# The catalogue of plugins

A plugin is a short text with a rule that Marcel follows when he makes the daily plan. This folder has the plugins that we offer to everybody. **None is on by itself, and no version of Ask Marcel reads this folder yet.**

| File | What it is |
|:---|:---|
| `<name>/plugin.md` | The whole text of the plugin. The user sees it before a yes |
| `<name>/card.json` | The card for the website |
| `categories.json` | The categories, in the order of the page |
| `index.json` | The list of all, for the program and for the website. A script makes it: never edit it by hand |

## Change or add one

1. Make or change the two files of its folder. The format is in [`plugins.md`](../skills/ask-marcel/references/plugins.md).
2. In `packages/ask-marcel`, run `bun run scripts/build-catalog.ts`. It names each problem, or writes `index.json`.
3. Run `bun test scripts/catalog.test.ts`.

The check takes only the kind `rule`, with a Proof line, in plain letters, with no address and no command. It cannot judge what a rule means. So a person reads each text, somebody tries it with an invented mailbox, and only then it lands.

Never put your own plugin here with real names, addresses or topics of your work: this repository is public.
