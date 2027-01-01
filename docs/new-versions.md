# New versions

[Ask Marcel](../README.md) · [Guide](guide.md)

## The check for a new version

When you use Ask Marcel, it asks GitHub if there is a newer version: once a day, or a second time when the first one gave no answer. When you ask for a new version, it always looks, and it tells you when it could not. It reads one small public file, [`latest.json`](../latest.json). The request says nothing about you, your company or your version. GitHub sees the internet address of your computer, as at a download, and we receive nothing.

It tells you at the end of a run, or after the answer to a question. A scheduled run has nobody to ask, so its last message only has one line about it, one time a day. Version 1.2.1 and older say nothing in a scheduled run: ask "Ask Marcel, is there a new version?". It downloads and installs nothing: you get the address of the release page and the name of the zip for your computer. The old test version `test-1` does not have this check, and it has a safety fault: it could run code from a prepared file in the folder where you start it. Please update it now, by hand.

| You want | Say |
|:---|:---|
| To look now | "update Ask Marcel" |
| No checks | "stop checking for updates" |
| The checks again | "check for updates again" |

For a computer where nothing may ask, set `ASKMARCEL_UPDATE_CHECK=off`.

## Update

1. Did you make a scheduled task for Ask Marcel? Pause it. Wait until no run is in progress, and close the files of the copy.
2. Delete the old zip in your Downloads folder. Then download the new one from [www.ask-marcel.com](https://www.ask-marcel.com/#install), do not unzip it, and [compare its fingerprint](releases.md#1-compare-the-fingerprint).
3. Open the same folder as before in your AI agent (in the Claude desktop app: **Code** tab, **Local**), drop the zip into the message box, and write: "Install this skill."
4. Your agent asks where to install, says that the program has no signature yet, and asks if the new one may take the place of the old one. It can be more than one question: read each one. Without your yes, the old version stays. It compares and checks the new version before it touches the old one. Then it starts the new version one time: when that fails, the old version comes back. It keeps one old version in the folder `ask-marcel-old`, beside the skills folder: the version before, or the one that is there already from an earlier update. After a full run with the new version, Marcel asks if he may delete it. Your copy, your plan, your plugins and your sign-in are in other places: they stay.
5. Open a new session in the same folder, and say "run Ask Marcel". Then start your scheduled task again. At the end of this first run, Marcel can ask if he may keep your copy up to date by himself: [the background update](background-update.md).

**Did it stop in the middle?** The old version stays, or comes back to its place. Your agent tells you where the unpacked new folder is, and offers to delete it.

Do you use the folder on more than one computer? Update each of them.

**Does the new version not work?** Ask your agent to put the version in `ask-marcel-old` back. It starts that version one time first. The new version then stays in the folder `ask-marcel-aside`, beside the skills folder. Ask your agent to delete it when you do not need it: the old version does not ask. An older version can refuse a file that the new one wrote: then it says so, and changes nothing. Does the old version not start? Then your agent changes nothing, and you can install its zip from the [list of releases](https://github.com/ask-marcel/ask-marcel/releases).

**Do you want to go back to an older version?** Finish each undo first, say "Ask Marcel, switch off the background update", and only then install the old version.

## From a version with another name

Before `test-1`, this skill had another name. Do you still have that version?

1. Pause each scheduled task of the old version, and wait for the end of a run in progress.
2. Install this version. Your agent finds the old skill folder, and asks a question of its own: did you pause the tasks, and may it remove this folder? Your yes to the install does not count for it. With no yes, the folder stays.
3. Change the sentence of each task to "run Ask Marcel phase 1", or let the agent do it: it asks for each one. The old sentence starts nothing any more.
4. Say "run Ask Marcel" one time, and answer its questions. Then start the tasks again.

A plugin of a marketplace with the old name: remove it, so that not both are there.
