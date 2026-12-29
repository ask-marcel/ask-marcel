# Build from the source

[Ask Marcel](../README.md)

| Folder | What it holds |
|:---|:---|
| [`skills/ask-marcel/`](../skills/ask-marcel/) | The text of the skill: what the agent reads |
| [`packages/ask-marcel/`](../packages/ask-marcel/) | The code of the program, its tests, its gates and its build |

The build and all commands are in [`packages/ask-marcel/README.md`](../packages/ask-marcel/README.md): see its sections [Install](../packages/ask-marcel/README.md#install) and [Package](../packages/ask-marcel/README.md#package).

The hooks of the repository are in `.githooks/`. Switch them on one time in each clone:

```bash
git config core.hooksPath .githooks
```

To build the zip for Bun, with no compiled program: [Run it with Bun](run-with-bun.md#build-it-yourself).

What changed in each version: [`packages/ask-marcel/CHANGELOG.md`](../packages/ask-marcel/CHANGELOG.md).
