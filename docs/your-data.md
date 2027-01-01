# What stays on your computer

[Ask Marcel](../README.md) · [Guide](guide.md)

The program keeps your data on your computer. Treat that computer and its backups as you treat your mailbox.

**What leaves it:** your AI agent sends the parts of your mail and files that a task needs to the company behind its AI model. We have no server and receive nothing.

## Where it is

| Where | What it holds |
|:---|:---|
| `~/.ask-marcel/token-cache.json` | The keys of your Microsoft 365 sign-in. A person or a program that copies this file can use them until they end, with no password. |
| `~/.ask-marcel/browser-profile/` | The browser session of the sign-in. It can stay signed in for about 90 days. |
| `~/.ask-marcel/runs/` | What each write changed, so that you can undo it: ids, subjects, the text that a draft had before, and files that were removed. A run stays for 30 days, and the next write after that deletes it. |
| `<work folder>/.marcel/store/` | A copy of your mail, calendar, tasks and chats as text files, with no encryption of its own. If you choose them: files, Teams channels, group inboxes, notes and plans too. A copy from an older version can also hold pages of people. |
| `<work folder>/.marcel/` | The memory, your open items, your answers about new teams and other new places, the research, the drafts of the last runs and the log of the writes. |
| `%LOCALAPPDATA%\ask-marcel\update.json` (Windows), `~/.local/share/ask-marcel/update.json` (Linux, Mac) | The newest version that Ask Marcel knows, the day of the last check, and your answers about it. |
| `background-job.json` in the same folder as `update.json` | Only with the background update: the paths of the work folders, and the program that the job starts. |
| `last-use.json` and `sign-in-asked.json` in the same folder | Only with the program of the package: the time of your last use of Ask Marcel (also in `.marcel/` of a work folder with the background update), and the time at which Microsoft asked for you. |
| `<work folder>/backups/` | Only when you ask for a backup: zips with your items, the memory, your plugins and your notes, with **no password**. |
| `<work folder>/.marcel/archive/` | Only after you put a backup back: the files from before. |
| `<work folder>/` | The plan of each week (`ask-marcel-plan-<day>.md`), and the files with the clean-up, the alerts and the texts for Teams. |

`~` is your user folder. `<work folder>` is the folder that you opened for Marcel. **Never give the folder `.ask-marcel` to anybody.**

## Make a backup

Microsoft 365 keeps your mail. It does not keep your open items, your decisions, your rules and your notes for Marcel: they are only on this computer.

- Say **"Ask Marcel, make a backup"**. You get one zip in the folder `backups` of your work folder. Copy it to a USB disk: a broken computer takes both.
- **The zip has no password.** It names people, and holds your decisions and your private notes. It also holds older texts of your lists of people and words, and the addresses of people and the words that you deleted. Give it to nobody.
- Your sign-in, the copy of your mailbox and the programs that a plugin starts are not in it.
- Marcel leaves out a file with a line that looks like a key or a password, and names it. He finds common forms only. An item with such a text stays in the zip, and he tells you its number.
- In a folder that OneDrive, iCloud, Dropbox, Google Drive, Box or Nextcloud copies, he asks each time: for a backup, and before he puts one back. He cannot know each cloud.
- **Look into your backup.** Open the zip and look, before you count on it.
- He makes a backup only when you say so, or before he puts one back. He deletes none.

To get it back, say **"Ask Marcel, put my backup back"**. He shows what is in the zip and what is there now, and asks. Your items and the memory are then those of the backup. When a plugin has a newer text here, he names it before your yes: the older text comes back. The files from before go to `.marcel/archive/`, which can hold a key too: delete that folder when all is well. Each plugin that comes back needs your yes again, and the next run looks at the last 14 days of mail. Is the backup older than that? Then the plan can miss older mail that came after it: look in Outlook.

## One sign-in reads and writes

You sign in through two web pages of Microsoft: the Teams web client, then the Microsoft 365 web page. Each page gives its own keys, with the rights that Microsoft gave to that page, and the program cannot ask for fewer. These rights include changes to your mail, and they can include more than the program uses.

**What the program does not do.** It has no command that sends a mail, posts in Teams or invites a person, and each write command is off until you turn it on. These are limits of the program, not of the keys: another program with a copy of the keys does not have them. A [plugin](plugins.md) can start another program too, so take plugins only from people you trust.

To see the rights, run `ask-marcel.exe tool ask-marcel-office-auth status`: it prints the names of the rights (`scopes`) of each key, and never a key. Do not open the token file, and do not give it to an agent.

## End the sign-in

To end the sign-in on this computer, run `ask-marcel.exe tool ask-marcel-office-auth logout`: it deletes the token file and the browser profile. It does not delete `~/.ask-marcel/runs/` or the work folder: delete them yourself when you do not need them. With no `runs` folder, no earlier write can be undone.

If you think that a person copied the keys, also sign out of all sessions in your Microsoft account, or ask your IT team to do it.

On Linux and Mac, the program is `ask-marcel`, with no `.exe`. To remove everything: [Remove Ask Marcel](remove.md).
