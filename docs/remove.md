# Remove Ask Marcel

[Ask Marcel](../README.md) · [Guide](guide.md)

1. In your Ask Marcel folder, in your AI agent, say **"Remove Ask Marcel"**, before you delete a folder. It says what goes and what stays, and asks for one yes. It switches off the background update and ends the sign-in, then removes the skill and the program, also the version before the last update (`ask-marcel-old`, beside the skills folder).
2. Your work folder stays: it has your plans and the copy of your mail in `.marcel/`. Delete it yourself when you do not need it.
3. The folder `.ask-marcel` in your user folder stays too. It holds what Ask Marcel changed in the last 30 days, for an undo. Delete it when you do not need it. A folder that starts with a dot can be hidden: on a Mac, press Command, Shift and the full stop key to see it.
4. Delete the zip.

Drafts and tasks that it made stay in Microsoft 365. Your conversations stay in the AI app: delete them there if you want.

The old test versions `test-1` and `test-2` do not know these words, and have no background update. Follow the file `READ-ME-FIRST.md` of your [release](https://github.com/ask-marcel/ask-marcel/releases).

## Stop the background update by hand

**Did you delete the skill folder already?** If you said yes to the background update, its job is still on your computer, also after an install with the zip. When the program was in that folder, the job can do nothing any more. When the program is in another folder (after `npx skills` or a marketplace), the background update goes on. In both cases, delete the job by hand:

| System | The job | How to delete it |
|:---|:---|:---|
| Windows | The task "Ask Marcel background update ..." | Open "Task Scheduler" from the Start menu, find it in "Task Scheduler Library", right-click, "Delete" |
| Linux | `ask-marcel-background.timer` | `systemctl --user disable --now ask-marcel-background.timer`, then delete this file and `ask-marcel-background.service` in `~/.config/systemd/user/` |
| Mac | `com.ask-marcel.background` | `launchctl bootout gui/$(id -u)/com.ask-marcel.background`, then delete `~/Library/LaunchAgents/com.ask-marcel.background.plist` |

Then delete the folder with the program: `%LOCALAPPDATA%\ask-marcel` on Windows, `~/.local/share/ask-marcel` on Linux and Mac.

To end the sign-in with no program, delete `~/.ask-marcel/token-cache.json` and `~/.ask-marcel/browser-profile/`.
