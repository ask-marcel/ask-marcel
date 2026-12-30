# No browser for the sign-in

Read this file when a sign-in tool gives the error code `browser_missing`, or when `signIn` of the collect file is `needs-browser`. For a computer with no screen, read only the section "Linux: no screen". The sign-in to Microsoft needs a browser. This computer has no Edge and no Chrome, and Ask Marcel has no browser of its own yet.

Another problem of a browser (it is there, but it does not open) has another error code. Then offer no download: show the owner the message.

## In a scheduled run (phase 1)

Never download, install or sign in. `plan` writes the request with the command in its first line. Copy this line to the first line of `questions.md`, and name it in the closing answer. Then continue the run as always. The sign-in can still work for some hours: when this collect updated the store, use it, and never an older one. When it did not, the plan says that the update failed.

## With the owner

1. Say it in plain words: "Ask Marcel needs a browser for the sign-in to Microsoft, and it finds none on this computer."
2. Ask one choice question, and wait for the answer:
   - **Install Edge or Chrome.** The owner does it. Ask Marcel finds it by itself.
   - **Let Ask Marcel download its own browser.** It is about 300 MB. It goes into `~/.ask-marcel/browsers/`, and only Ask Marcel uses it.
3. After a yes to the download, run `install-browser` of `ask-marcel-office-auth` as a background command, with the `command` array that `paths` prints. It can take some minutes. With no yes, download nothing.
4. When it ends well, run the login command that you wanted to run. No restart is necessary: each call of the program looks for the browser again. Only an MCP server of `ask-marcel-office-auth` that the owner started himself needs a restart.
5. When it fails, show its last lines. The usual cause is the network or a proxy.

## Linux: missing parts of the system

When the message names `install-browser --with-deps`, the browser needs libraries of the system. `sudo` can ask for the password, so the owner runs this command himself, in his own terminal. Give him the whole line of the message.

## Linux: no screen

A Linux computer has no screen when `DISPLAY` and `WAYLAND_DISPLAY` are both empty. The sign-in opens a window, so it needs a screen, also when it renews itself. A server without one needs a virtual screen. The steps are in the guide of the sign-in tool: https://github.com/ask-marcel/ask-marcel-office-cli/blob/main/auth/USAGE.md#a-linux-server-with-no-screen. They come from one server with Ubuntu. Write `<bin>/ask-marcel tool` before `ask-marcel-office-auth`. The owner installs `xvfb` and `x11vnc` himself: `sudo` can ask for the password.

- **A person must sign in** (the first time, or `needs-owner`): the section "Sign in through VNC" of the guide. The owner sees the window on his own computer and types the password there, never in the chat. In its step 4, use `login --renew`. Never start this sign-in with `xvfb-run`: nobody can see that window.
- **`collect`**: put `xvfb-run -a` before the whole command. It keeps `--out` as it is. When the sign-in has 2 hours or less left, `collect` renews it in a window that nobody must answer. When Microsoft asks for a person, it gives `needs-owner`.
- **Other commands:** start them without `xvfb-run`. It mixes the log with the answer.
- **After a `collect` without a virtual screen**, `signIn` is `not-checked` when the sign-in had to renew itself. The reason names the screen, or says that the last try failed a short time ago. Then no new window opens for 15 minutes, and up to 1 hour after more failures, also under `xvfb-run -a`. Wait, or let the owner sign in as above. With no renewal, Microsoft 365 stops about 24 hours after the last sign-in.
- **The background update** starts with no `xvfb-run`, so it cannot renew the sign-in on such a computer. Ask Marcel never starts `xvfb-run` by itself. Tell the owner before he switches it on.

## The command of the message

The message and the plan give the whole line, with the path of this program:

| System | Form |
|:---|:---|
| Windows | `& "<path>\ask-marcel.exe" tool ask-marcel-office-auth install-browser`: for PowerShell. It does not work in `cmd` or Git Bash. |
| Linux, Mac | `"<path>/ask-marcel" tool ask-marcel-office-auth install-browser` |

With the zip for Bun, the line on Windows is longer, and starts with Bun. Give the owner the line as it is. A `login` command in a message has the same form. For your own calls, use the array of `paths`: it works in each shell.
