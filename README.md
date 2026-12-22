# ask-marcel skills

Skills for coding agents that work with Microsoft 365. Each skill has its text in `skills/<name>/` and its code in `packages/`.

## Skills

| Skill | Text | Code | What it does |
|:---|:---|:---|:---|
| ask-marcel-auto-chef | [`skills/ask-marcel-auto-chef/`](skills/ask-marcel-auto-chef/) | [`packages/auto-chef/`](packages/auto-chef/) | Makes a daily action plan and unsent reply drafts from Microsoft 365, with a local markdown store |

## Install

There are two ways. Both put the folder `ask-marcel-auto-chef` into the user skills folder of your agent. Your data stays in the workspace folder `.auto-chef/`, outside the skill folder.

| Way | What you do |
|:---|:---|
| The zip | Download `ask-marcel-auto-chef-<version>-win-x64.zip` from the release, drop it into your agent, and ask it to install this skill locally. The agent follows `INSTALL.md` of the zip: it copies the folder, and starts no program. The zip has one exe, `bin/auto-chef.exe`, which also holds decant and the three office tools, so the machine needs nothing else: no Bun, no Node, no npm. |
| `npx skills` | `npx skills add ask-marcel/ask-marcel` copies the text of the skill, with no exes. At the first run, the agent asks you, then runs `get-tools.ps1` of the skill: it gets the zip of the same version from the release, checks its SHA-256 and the signature, and puts the exe in `%LOCALAPPDATA%\ask-marcel\auto-chef\<version>`. |

A third way is in test: `.claude-plugin/marketplace.json` offers the skill as a plugin, so an app that reads marketplaces installs and updates it. The app copies this whole repository into its cache, and loads only the one skill of it. The program comes as with `npx skills`. Do not use it before the first release: `get-tools.ps1` downloads nothing before then.

To update, replace the folder `ask-marcel-auto-chef` with the one of the new version.

## Plugins

A plugin is one markdown file that adds a source, a research tool or a rule to the daily run, with no change to the skill. A full run works with no plugin. A source plugin has three parts:

| Part | What it does | Who uses it | Where it is in the file |
|:---|:---|:---|:---|
| Collect | Gets the new data of the source | `collect` (kind `script`), or the main run (kind `agent`) | `run` and `output`, or `## Collect` |
| Read | Tells the triage how to read that data | The triage | `## Read` and `## Rules` |
| Research | Gives the researcher read-only commands | The researcher | `## Research` |

A rule plugin (`kind: rule`, planned) gives rules and a map to the helper agents. The complete guide, with the front matter, the problems and their causes, and one sample of each kind: [`skills/ask-marcel-auto-chef/references/plugins.md`](skills/ask-marcel-auto-chef/references/plugins.md). A test of the package runs each sample of the guide through the real parser.

## Releases

Each release has the tag `<skill>-v<version>`, for example `auto-chef-v0.1.0`, and holds two files:

| File | Content |
|:---|:---|
| `ask-marcel-auto-chef-<version>-win-x64.zip` | The skill for Windows x64: the text, `VERSION.json` and `bin/auto-chef.exe` |
| `ask-marcel-auto-chef-<version>-win-x64.zip.sha256` | The SHA-256 checksum of the zip |

```bash
gh release download auto-chef-v0.1.0 --repo ask-marcel/ask-marcel
```

## Verify a release zip

1. Compare the checksum of the zip with the `.sha256` file:

   ```powershell
   Get-FileHash .\ask-marcel-auto-chef-0.1.0-win-x64.zip -Algorithm SHA256
   ```

2. Read `ask-marcel-auto-chef/VERSION.json`: it names the version of the skill, the signer of the exe, and the version and the commit of each tool inside it.
3. Check the signature of the exe, then run it:

   ```powershell
   Get-AuthenticodeSignature .\ask-marcel-auto-chef\bin\auto-chef.exe
   .\ask-marcel-auto-chef\bin\auto-chef.exe --version
   .\ask-marcel-auto-chef\bin\auto-chef.exe paths
   ```

   `paths` must name each tool with `"place": "package"` and the command `["<path of auto-chef.exe>", "tool", "<tool>"]`.

## Build from the source

The code, the tests, the gates and the build of each skill are in its package. For auto-chef: [`packages/auto-chef/README.md`](packages/auto-chef/README.md), section Package. The hooks of the repository are in `.githooks/`:

```bash
git config core.hooksPath .githooks
```

## License

MIT, see [LICENSE](LICENSE).
