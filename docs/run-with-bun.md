# Run Ask Marcel with Bun

[Ask Marcel](../README.md) · [Releases](releases.md)

**For whom:** you have [Bun](https://bun.sh), and you do not want to run a compiled program that has no signature. For everybody else, the normal zip from [www.ask-marcel.com](https://www.ask-marcel.com/#install) is easier: it needs nothing else.

This way comes with version 1.0.1.

Each version is started and tested automatically on Windows, Linux and Mac. We have no report of a real sign-in with this zip yet.

## What you need

- Bun 1.4.5 or newer: `bun --version` shows yours.
- All that the [guide](guide.md#what-you-need) says: a Microsoft 365 work account, an AI agent, and Edge or Chrome.
- On Linux and Mac, a skills folder with no `?` and no `\` in its path. Bun cannot start a file there.

## Install

1. Download `ask-marcel-bun.zip` from the [release page](https://github.com/ask-marcel/ask-marcel/releases/latest). It is one zip for Windows, Mac and Linux. Do not unzip it.
2. [Compare its fingerprint](releases.md#1-compare-the-fingerprint), with this file name.
3. Drop it into your AI agent, and write: "Install this skill." From here, the [guide](guide.md#install) counts.

Your agent starts Ask Marcel for you. **Do you start it yourself? Use only the full command that it gives, never `bun <file>`:** without the options in that command, Bun can run code from the folder that you are in.

Did you set `BUN_OPTIONS` or `BUN_INSPECT_PRELOAD` on your computer? Bun follows them before Ask Marcel starts, and they can name code to run. On Linux and Mac, `bin/ask-marcel` removes them for its start, also a useful one such as `--use-system-ca`, which lets Bun trust the certificates of your company. For that, set `NODE_USE_SYSTEM_CA=1`: Bun follows it in each start. On Windows, and in each command that starts Bun directly, they count: remove them yourself if you do not want that.

## Update

Ask Marcel tells you about a new version and names this zip again. Install it the same way. You can also change to the normal zip, or back: your copy, your plan and your sign-in stay. On Windows, a [plugin](plugins.md) that starts Ask Marcel is then off: its command must change, and you say yes to it again.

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

You need Git, a network, and the Bun version that `release-pins.json` names: another Bun writes other files. The build uses three repositories, next to each other in one folder:

| Repository | What it holds |
|:---|:---|
| [ask-marcel](https://github.com/ask-marcel/ask-marcel) | Ask Marcel and the build |
| [ask-marcel-office-sync](https://github.com/ask-marcel/ask-marcel-office-sync) | The tool that makes your copy |
| [ask-marcel-office-cli](https://github.com/ask-marcel/ask-marcel-office-cli) | The tools to sign in, read and write |

1. Get the three, and take the tag of your version. The build refuses a later commit with the same version.

   ```bash
   git clone https://github.com/ask-marcel/ask-marcel
   git clone https://github.com/ask-marcel/ask-marcel-office-sync
   git clone https://github.com/ask-marcel/ask-marcel-office-cli
   git -C ask-marcel checkout v1.0.1
   ```

2. Open `ask-marcel/packages/ask-marcel/release-pins.json`. Take the `commit` of `sync` and the one of `office`.

   ```bash
   git -C ask-marcel-office-sync checkout <commit of sync>
   git -C ask-marcel-office-cli checkout <commit of office>
   ```

3. Install the libraries of each one. No script of a library runs.

   ```bash
   (cd ask-marcel-office-sync && bun install --frozen-lockfile --ignore-scripts)
   (cd ask-marcel-office-cli && bun install --frozen-lockfile --ignore-scripts)
   cd ask-marcel/packages/ask-marcel
   bun install --frozen-lockfile --ignore-scripts
   ```

4. Build the zip. It is then in `dist/`.

   ```bash
   bun run scripts/build-package.ts --unsigned --platform bun
   ```

Your fingerprint is not the one of the release, because a zip holds its time. So compare the files in `bin/program/`. In the files of the three office tools (`ask-marcel-office-auth.js`, `-read.js` and `-write.js`), some hundred lines can still differ from build to build: the bundler of Bun writes them, in small blocks whose names start with `init_`. The other five files are the same.
