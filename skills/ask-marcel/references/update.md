# A newer version of Ask Marcel

`paths` gives `update` when there is a newer version that the owner did not hear about yet. Ask Marcel only tells the owner. Never download or install a version by yourself, and do not open the release page.

## 1. When to say it

- **A run with the owner:** one question, in step 11.
- **One question:** one line, after the answer. Never before it.
- **A scheduled run (phase 1):** say nothing, write nothing about it, and do not run `update`. Phase 2 asks.
- One time in a conversation. When a command of this page fails, or an older program does not know it, say nothing and go on.

`<ask-marcel> update` starts seven quiet days for this version. Run it only right before you tell the owner.

## 2. In a run

Run `update`. When `isNewer` is true, ask: "A new version of Ask Marcel is ready: <newest>. You have <installed>. Do you want it?"

| Answer | Do |
|:---|:---|
| Yes | Give the `steps` as a numbered list, in the language of the owner. Do not change the address, the file name or the words in quotes. |
| Later | Nothing. The question comes back after seven days. |
| Not this version | `update --skip <newest>` |
| Stop checking for updates | `update --off`. Tell the owner: "check for updates again" turns it on. |

An answer that the program could not keep: say so. No answer is "Later", and the run does not wait for it.

## 3. After one question

Run `update`. When `isNewer` is true, add this line under the sources: "A new version of Ask Marcel is ready. Say "update Ask Marcel" if you want it." Ask nothing. The answers of section 2 count here too.

## 4. The owner asks for it

- **"Update Ask Marcel", "is there a new version?"**, with no zip: run `update`, also when an older version was skipped or the checks are off.
  - `isNewer` is true: give the `steps`.
  - It is false, and `newest` has a version: there is no newer one, as of `checkedOn`.
  - `newest` is `null`: say that the check did not work today, and give `page`.
- **"Stop checking for updates":** `update --off`. **"Check for updates again":** `update --on`.
- **With a zip:** `INSTALL.md`.

When the owner asks what the check sends: at most once a day it reads one public file on GitHub. GitHub sees the internet address of the computer, as at a download. Nothing goes to the people who make Ask Marcel.
