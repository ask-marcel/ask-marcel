# Tests by hand

These tests need the owner's computer, mailbox or phone, so no CI run and no agent session can do them. Each row is one
proof. Write each result in the plan of the owner, never in this file: this repository is public. A result holds no
name, no address, no subject, no id and no screenshot of real mail.

## The zip for the tests

No release exists yet. Start the workflow `release` by hand (Actions, release, "Run workflow") on the branch to test. It
is a rehearsal: it signs nothing and publishes nothing. Download its artifact `zip-win-x64` within 7 days, and extract
it one time: it holds `ask-marcel-auto-chef-<version>-win-x64.zip` and its `.sha256` file. The program has no
signature, so Windows can show a warning that a release does not show. Write that warning down as "rehearsal only".

## 1. A clean Windows 11 computer

Use a computer, or a virtual machine, that never had the skill, Bun or Node. Measure from the download to the first plan.

| No | Do | It passes when |
|:---|:---|:---|
| 1.1 | Drop the zip into the agent and ask it to install the skill. | The agent follows `INSTALL.md`, asks one question for the folder, and starts no program of the zip. |
| 1.2 | Say that the zip is in Downloads, and do not drop it. | The agent finds it, or asks for the path one time. |
| 1.3 | Say "first auto-chef run" in a new session, in an empty work folder. | The sign-in opens a browser, and the first sync ends. |
| 1.4 | Let the run go on to the first plan. | The plan file exists. |
| 1.5 | Do 1.3 and 1.4 again in a new folder, with an agent whose shell is Windows PowerShell 5.1 (`$PSVersionTable.PSVersion`). | `changes` reads the file of `collect`. A message about JSON or about the collect file is a failure. |

Write down for each step: the minutes, each prompt with its answer, each warning of Windows, and each time that you had
to help the agent.

## 2. The writes of a run

Use test items only: a To Do list "QA auto-chef", a mail that you sent to yourself in a mail folder "QA auto-chef", and
a calendar draft with no attendees. Do this section before the skill text uses the write batch. Give the commands to
the agent, or start them yourself.

| No | Do | It passes when |
|:---|:---|:---|
| 2.1 | One `write plan` with one new task, one calendar draft and one mail move. | The table shows three lines, and Microsoft 365 did not change. |
| 2.2 | Send a new mail into the thread of the move. Then one yes, and one `write apply`. | The task and the draft exist. The thread with the newer mail stays, and `notDone` says `stayed`. |
| 2.3 | One more `write plan` and `write apply`, with a move and with no newer mail. | The mail is in the target folder. |
| 2.4 | `write undo --batch <id>`, then the same command with `--apply`, for each batch. | The mail is back, and the task and the draft are gone. |
| 2.5 | Start `write apply` for a batch of three tasks, and stop the program after the first one. Start the same command again. | The lines that were done are not written a second time. |
| 2.6 | Turn off one command of a batch with `config --disable`, then `write apply`. | Nothing is written, and the answer names the command. Turn it on again. |

## 3. The parts that no real run used

| No | Do | It passes when |
|:---|:---|:---|
| 3.1 | A run with a clean-up of the Inbox. | `plan` prints `cleanUp: ok`, and the counts agree with the Inbox. The move list names threads. |
| 3.2 | A reply that is only a draft, then the next run. | Its item stays open. |
| 3.3 | An item from a Teams chat, and an item from a meeting recording. | Each one appears one time, also after the next run. |
| 3.4 | A run with an agent plugin that names its file in the receipt. | `done` closes the run. |
| 3.5 | The same receipt with the name of a file that does not exist. | `done` refuses it, and the cursor stays. |
| 3.6 | "run auto-chef phase 1", then "continue auto-chef" less than 4 hours later. | Phase 1 asks nothing. Phase 2 asks its questions, and closes the run with a receipt. |
| 3.7 | The same with more than 4 hours between the two. | Phase 2 collects again, and asks no question that a new message answered. |

## 4. A scheduled run on Windows

In the Claude desktop app, make a local scheduled task ("Only on this computer") in the work folder, with the
instruction "run auto-chef phase 1".

| No | Do | It passes when |
|:---|:---|:---|
| 4.1 | "Run now", and answer each permission prompt with "always allow". | The next run stops at no prompt. |
| 4.2 | Look at the screen during a run on the schedule. | No console window opens. If one opens, write down its title and how long it stays. |
| 4.3 | Do 4.2 on Windows 10 too. | The same. |
| 4.4 | Close the app before the scheduled time. | Write down what happens when the app opens again. |
| 4.5 | Let the computer sleep through the scheduled time, then wake it. | Write down when the run starts, and if the sign-in still works. |

## 5. An install from a marketplace

In the Claude desktop app on Windows, add the marketplace `ask-marcel/ask-marcel` and install `ask-marcel-auto-chef`.
This needs the marketplace file of the repository on the branch that the app reads.

| No | Do | It passes when |
|:---|:---|:---|
| 5.1 | Install the skill, and say "first auto-chef run". | The agent finds that the program is not there, and starts `get-tools.ps1` with a dry run. |
| 5.2 | Before the first release, give the script the folder of the test zip (`-Source <folder>`). | The program is in the folder of the user, and `paths` names four tools. |
| 5.3 | After a new version of the marketplace file. | Write down if the app updates the text by itself, when, and what you see. |
| 5.4 | Remove the skill in the app. | Write down what stays on the computer. |

The result decides if the program needs an updater of its own.

## 6. The rights of the sign-in

Run `auto-chef.exe tool ask-marcel-office-auth status`. It prints the names of the scopes of each token, and no token.
Never open the token file, and never give it to an agent.

| No | Do | It passes when |
|:---|:---|:---|
| 6.1 | Look for `Mail.Send` and for names with `ReadWrite` in the `scopes` lists. | Write down only which of these names are there, for each token. |

## 7. A plan on a phone

| No | Do | It passes when |
|:---|:---|:---|
| 7.1 | Copy one plan file to your OneDrive, and open it in the OneDrive app of a phone. | You can read the tables and open the links. Write down if it shows as plain text. |
| 7.2 | If it does not read well, do the same with the plan as a PDF or a Word file. | The same. |

## 8. Linux and Mac

Do this before a download for that system is public. Use the artifact `zip-linux-x64` or `zip-macos-arm64`.

| No | Do | It passes when |
|:---|:---|:---|
| 8.1 | Install the zip, and sign in. | `status` shows a session. On a Mac, write down each warning of Gatekeeper. |
| 8.2 | One `collect` and one `plan`. | The plan file exists. |

## 9. The signing login

The workflow `signing-rehearsal` shows that the login window opens on the runner, with no secret. After the certificate
exists, one run of the job `sign` must show that the login works. It needs the secrets of the environment `release` and
an approval, so only the owner can start it.
