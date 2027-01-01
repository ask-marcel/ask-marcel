# The background update

[Ask Marcel](../README.md) · [Guide](guide.md)

Ask Marcel can keep the copy up to date while you work. It asks you first, and without your yes nothing runs. After a yes, a job in the scheduler of your computer starts it every 30 minutes, in the hours that you chose, also when your AI app is closed. It works while the computer is on and you are signed in to it: on Linux too, the first update of a day comes only after you signed in to the computer. It uses no AI, and it changes no mail, no event and no task.

**One thing it puts into Microsoft 365:** for slides or an `.rtf` file in a new mail or group post, it puts a copy in the folder `.ask-marcel-temp` of your OneDrive to make a PDF, then deletes it. When that delete fails, the copy can stay there.

| What | How often |
|:---|:---|
| Mail, calendar, chats and To Do | About every 30 minutes |
| All the rest that you chose, for example files, Teams channels and Planner | About every 2 hours |

## The sign-in window

About once a day, a browser window for the Microsoft sign-in can open by itself, and it should close again by itself. If nobody answers it, there can be two windows a day, and three on the first day or with very long hours. All your work folders count together. When Microsoft asked for your password or your phone, no other window opens by itself until you signed in: the update waits. Your copy then gets no new mail when the old sign-in ends, mostly within 2 hours. A window that opens without a word from Marcel closes after about 90 seconds. Do not type in it, and do not approve a sign-in request on your phone that you did not expect. When Ask Marcel says that you must sign in, say "Ask Marcel, sign in".

## When you stop using Ask Marcel

When nobody used Ask Marcel for 14 days, the background update switches itself off. The days of a pause do not count. The morning plan counts as use: while it comes, the update stays on. When you come back, Ask Marcel tells you and asks one time if it shall be on again, with the same days and hours. After a long holiday, you have to switch it on again.

## Where it ran

It ran for a whole working day on Linux, with a real account. That was version 1.0.0. On one Windows computer, the set-up and a first update worked.

## Your words for it

| You want | Say |
|:---|:---|
| To know if it works, and why a start was skipped | "Ask Marcel, is the background update on?" |
| A pause for some days | "Ask Marcel, pause the background update until Monday" |
| To stop it | "Ask Marcel, switch off the background update" |
| To start it again | "Ask Marcel, switch on the background update" |

**Before you delete a folder of Ask Marcel**, say "Remove Ask Marcel". Else the job can go on: [Remove Ask Marcel](remove.md).

**The morning plan is a second thing.** After your yes, Ask Marcel also asks if your plan shall be ready each morning. That one uses your AI subscription, and it needs the app open and the computer awake. To stop it: "Ask Marcel, stop the morning plan".
