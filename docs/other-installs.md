# Other ways to install

[Ask Marcel](../README.md) · [Guide](guide.md)

**Use the zip from [www.ask-marcel.com](https://www.ask-marcel.com/#install).** It is the one way that works completely today. The two others are for developers, and they are not ready: they wait for a signed program.

Each way puts the folder `ask-marcel` into the user skills folder of your agent. Your data stays in the workspace folder `.marcel/`, outside the skill folder.

| Way | What it does | Today |
|:---|:---|:---|
| The zip | You drop `ask-marcel-win-x64.zip` (or the one for Mac or Linux) into your agent and ask it to install this skill locally. The agent follows `INSTALL.md` of the zip: it compares the SHA-256 of the zip with the one on the release page, copies the folder, and starts no program. For a zip that is not on the release page, you give its `.sha256` file. The zip has one program, `bin/ask-marcel.exe` (`bin/ask-marcel` on Mac and Linux), which also holds ask-marcel-office-sync and the three office tools. So the machine needs no Bun, no Node and no npm. | Works |
| `npx skills` | `npx skills add ask-marcel/ask-marcel` copies the text of the skill, with no program. At the first run, the agent asks you, then runs a script of the skill. On Windows, `get-tools.ps1` is made to get the zip of the same version from the release, check its SHA-256 and its signature, and put the program in `%LOCALAPPDATA%\ask-marcel\<version>`. On Linux and Mac, `get-tools.sh` downloads nothing: you give it the folder of the zip. | **This does not work yet:** the programs have no signature, so the script downloads nothing. Use the zip. |
| A marketplace | See below | In test |

## The marketplace

`.claude-plugin/marketplace.json` offers the skill as a plugin, so an app that reads marketplaces installs and updates it. The app copies this whole repository into its cache, and loads only the one skill of it. The program comes as with `npx skills`.

Do not use it before the first signed release: `get-tools.ps1` downloads nothing before then.
