# Run Ask Marcel with Bun

[Ask Marcel](../README.md) · [Releases](releases.md)

**For whom:** you have [Bun](https://bun.sh), and you do not want to run a compiled program that has no signature. For everybody else, the normal zip from [www.ask-marcel.com](https://www.ask-marcel.com/#install) is easier: it needs nothing else.

This way comes with version 1.0.1.

## What you need

- Bun 1.4.5 or newer: `bun --version` shows yours.
- All that the [guide](guide.md#what-you-need) says: a Microsoft 365 work account, an AI agent, and Edge or Chrome.

## Install

1. Download `ask-marcel-bun.zip` from the [release page](https://github.com/ask-marcel/ask-marcel/releases/latest). It is one zip for Windows, Mac and Linux. Do not unzip it.
2. [Compare its fingerprint](releases.md#1-compare-the-fingerprint), with this file name.
3. Drop it into your AI agent, and write: "Install this skill." From here, the [guide](guide.md#install) counts.

Your agent starts Ask Marcel for you. **Do you start it yourself? Use only the full command that it gives, never `bun <file>`:** without the options in that command, Bun can run code from the folder that you are in.

## Update

Ask Marcel tells you about a new version and names this zip again. Install it the same way. You can also change to the normal zip, or back: your copy, your plan and your sign-in stay.

## What is different

| | The normal zip | The zip for Bun |
|:---|:---|:---|
| In `bin/` | One compiled program, with Bun inside | Files that you can read. Your own Bun runs them. |
| Size | 47 to 60 MB | About 10 MB |
| Bun | Not needed | You install it and keep it up to date |
| Signature | None yet | None, and no program of ours to sign |

**It is not safer by itself.** The code is the same, and it can do the same with your mailbox. You can read it, but only the fingerprint shows that your zip is the one of the release page.

Do you remove Bun? Then Ask Marcel does not start, and the [background update](background-update.md) stops without a message.

## Read the code

Unzip a second copy, and open `ask-marcel/bin/program/`. Each part is one file: `ask-marcel.js` for Ask Marcel, and one for each tool. The files are long, because they hold the libraries too. Above each part, a line such as `// src/main.ts` names the source file. `VERSION.json` names the commit of each tool, so you can compare with the source on GitHub. The sign-in uses Playwright, in `bin/node_modules/`.

## Build it yourself

You need the three repositories next to each other. The [build page](build.md) names the folders. Then, in `packages/ask-marcel`:

```bash
bun run scripts/build-package.ts --unsigned --platform bun
```

The zip is in `dist/`. Your fingerprint is not the one of the release, because a zip holds its time. So compare the files in `bin/program/`. A few lines that start with `init_`, which the bundler of Bun writes, can still differ from build to build.
