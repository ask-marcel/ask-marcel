# New versions

[Ask Marcel](../README.md) · [Guide](guide.md)

## The check for a new version

When you use Ask Marcel, at most once a day, it asks GitHub if there is a newer version. It reads one small public file, [`latest.json`](../latest.json). The request says nothing about you, your company or your version. GitHub sees the internet address of your computer, as at a download, and we receive nothing.

It only tells you. It downloads and installs nothing: you get the address of the release page and the name of the zip for your computer. The old test version `test-1` does not have this check: please update it by hand.

| You want | Say |
|:---|:---|
| To look now | "update Ask Marcel" |
| No checks | "stop checking for updates" |
| The checks again | "check for updates again" |

For a computer where nothing may ask, set `ASKMARCEL_UPDATE_CHECK=off`.

## Update

1. Did you make a scheduled task for Ask Marcel? Pause it. Wait until no run is in progress, and close the files of the copy.
2. Download the new zip from [www.ask-marcel.com](https://www.ask-marcel.com/#install). Do not unzip it.
3. Open the same folder as before in Claude (**Code** tab, **Local**), drop the zip into the message box, and write: "Install this skill."
4. Claude finds the old version and asks if the new one may take its place. Say yes. It unpacks the new version beside the old one and checks it, and deletes the old folder `ask-marcel` last. Your copy, your plan and your sign-in are in other places: they stay.
5. Open a new session in the same folder, and say "run Ask Marcel". Then start your scheduled task again.

Do you use the folder on more than one computer? Update each of them.

**Do you want to go back to an older version?** Finish each undo first, say "Ask Marcel, switch off the background update", and only then install the old version.

## From a version with another name

Before `test-1`, this skill had another name. Do you still have that version?

1. Pause each scheduled task of the old version, and wait for the end of a run in progress.
2. Install this version. Your agent knows the old skill folder, and removes it after your yes.
3. Change the sentence of each task to "run Ask Marcel phase 1". The old sentence starts nothing any more.
4. Say "run Ask Marcel" one time, and answer its questions. Then start the tasks again.

A plugin of a marketplace with the old name: remove it, so that not both are there.
