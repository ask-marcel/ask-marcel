# Changelog

All notable changes of the ask-marcel package. The version follows semantic versioning: a
change to the JSON output of a command, or to the workspace files, that an older skill text cannot
read is a major change.

## 1.5.0 - not public yet

No change yet.

## 1.4.2 - 2027-01-01

- **A missing file of your open work is told too.** Before, the plan came with almost no open work and no warning. Now Marcel stops first, and
  offers the list of his last run or a backup. He keeps that list until you chose. A new work folder starts as before.
- **The better choice stands first.** When a backup has each item that can still be read, and nothing was written after it, Marcel recommends
  the backup. He does it too when nothing can be read any more.
- **After a rescue, new work gets no number that the last plan or the last list still shows for other work.** When you keep what can be read, this
  counts for the newest backup too. When the last plan cannot be read at that moment, Marcel changes nothing and says it.
- **Two items with one number come apart after a rescue.** When a damaged file had two items with one number, the older one gets a new number. It no
  longer names the draft and the task of the newer one.
- **The plan says what was done.** After your yes to the list of changes, Marcel makes the plan again. The mail clean-up says "done", or how many
  moves are done, and a calendar draft with a new time says so. Before, both stayed "proposed" until the next run.
  A move that you take back does not count, and Marcel does not propose it again.
- **One library that always fails does not stop the question on the old version.** After a full run that read your mailbox, Marcel asks if he
  shall delete it.
- **A cut program never counts as an old version.** An update, and the way back, start it one time and look at its number before they trust it.
  A new version must print its number too, before the version that worked until then goes.

## 1.4.1 - 2027-01-01

- **Long rows of your team take no place from a near deadline.** On the first page, a person with many items has a row with three of them
  and "+21 more". A near deadline of this person always stays in the row. When the page is still full, its texts get shorter before a near deadline loses its row.
- **The agent is told when it forgot to choose the rows of the first page.** The step that writes the plan names them now, and `plan` says it
  in `chooseRows`. The plan is still written.
- **After an update from an old version, the deadlines come in parts.** `items` names 20 items in one run, the most urgent first, and the count of
  the others. The next runs go on until each item has an answer. Before, it named all of them at once, and after the first answer never again.
- **A copied folder has one line in the digest.** 40 or more changed files of one folder in OneDrive, SharePoint or Loop have one line with
  their count. `changes.jsonl` still has each file.
- **The background update says why it skipped a start.** "Is the background update on?" names the skipped starts of the last day and the reason.
- **The guide says what Linux does.** The first background update of a day comes only after you signed in to the computer. Marcel can offer
  the setting that changes this, and sets it only after your yes.
- **An update keeps the version before it.** It stays in `ask-marcel-old`, beside the skills folder, until the new version made a full run.
  Then Marcel asks if he shall delete it. There is never more than one.
- **More than 7 near deadlines all have a row.** While the first page has less than 700 words, "Now" shows each deadline of today and tomorrow.
- **Team on the first page counts right.** "+21 more" has all late items of the person, also those without a row. With no row at all, the page
  says how to chase somebody from the chat.
- **The near deadlines over 7 stand in a short list** under the rows of "Now", with the words "Also due by tomorrow".
- **`plan` names the near deadlines that have no room on the first page** (`deadlinesWithNoRow`). When the program chooses the rows, the
  decisions stand by their day, the earliest first.
- **One number, one date in Team.** Each item of a row stands one time, with its date beside its number. The last day of an item is always
  called its deadline.
- **A way on when the file of your open work is damaged.** Marcel says how many items he can still read, and asks: keep them, put a
  backup back, or change nothing. He never deletes the damaged file. When items were lost, he looks again at the last 14 days of
  mail, the last plan, your open tasks and your drafts, so that what still asks you something comes back. New work gets no number that the
  last plan shows for other work.
- **A full disk leaves no empty lock.** Before, such a file could stop the next starts for some minutes.
- **A backup names the right reason for a damaged item file.** `backup` and `backup restore` say that the file is damaged or cut.
- **Team says why an item is there today.** A chase of today with a deadline in two weeks shows "today", and not the far deadline.
- **`plan` names the row and the field that is null** on the first page, for example an unknown `chat`, and says to leave the field out.
- **"Put the old version back" has its own steps.** The agent holds the background update, changes the two versions, and starts the update again. Before, he tells you
  where both versions are, so that you can go on when he stops in the middle.
  Marcel asks to delete the old version only after a full run that reached Microsoft 365.
- **A run with no connection takes nothing for a change of yours.** The copy is old then, so Marcel does not compare your drafts with it.

## 1.4.0 - 2027-01-01

- **Fewer sign-in windows.** When Microsoft asked for your password or your phone and you did not sign in, the background update and the
  morning plan open no window again until you did. Before, the next one could come some hours later, each with a request to your phone.
  A run that you start yourself can still open one. "Ask Marcel, sign in" always does.
- **Marcel tells you before a window opens.** In a run with you, he says that the sign-in renews itself now, and what to do when the
  window asks for something. This window waits 5 minutes. Before, it closed after 90 seconds, also while you typed your password. When Microsoft ends a sign-in early, he cannot know it before, and the window comes without a word.
- **One count of the windows for all your work folders.** Before, each work folder counted for itself, so two folders could open twice as many.
- **The background update stops when you stop.** When nobody used Ask Marcel for 14 days, it switches itself off. A pause does not count.
  When you come back, Marcel tells you and asks one time if it shall be on again, with the same days and hours.
- **You see a double task before your yes.** When Marcel already made a task with a date in an earlier run, the list of changes that he shows
  you now has the same task under the refused lines, with the way to have it again. Before, he refused it only after your yes.
  The same new task two times in one list is planned one time.
- **A damaged file of your open work is told at the start.** `check` says it before the run does any work, and gives the right reason: the
  file is damaged or cut. Before, `check` said that all was ready, and the reason named a number that was good.

## 1.3.0 - 2027-01-01

- **The deadlines of today and tomorrow always have a place on the first page.** Marcel now keeps the deadline of an item beside the day
  to do it, and shows both. The page is made again when such a deadline has no row and there is room. When not all of them fit,
  one line on top gives their number and their ids. On a Friday, Monday counts as tomorrow. Marcel can only use a deadline that he found
  in a mail, a chat or a file. The first run with this version looks for the deadlines of your open items. When a task that waits for a
  person comes again with another deadline, the earlier one counts, and he tells you both.
- **A new day with nothing new has its own plan.** Before, Marcel said "nothing new" and kept the plan of the day before, also when work was
  due that day. Now he makes the page of today when something is late, or due by the next working day, and names it. A second run
  on the same day with nothing new stays short.
- **A slow plugin can rest.** With `every_hours: 6` in its file, `collect` starts it only when its last run began 6 hours ago or more. The
  plan then uses its last files, and says from when they are. A failed run is tried again at once. Without the line, nothing changes.
- **Plugins can run side by side.** A plugin with `side_by_side: <word>` runs beside the others, three at most. Plugins with the same word
  never run together: the word names what they share, such as a site or a sign-in. Two plugins with one output folder never do either.
  Each new line needs one yes for its file, as each change does.
- **A `collect` that is stopped stops its plugins too.** Before, a plugin went on after Ctrl+C or a stop by the AI app, and the next run
  started it a second time beside the first one. When an AI app on Linux or Mac asks `collect` to end, a sign-in or an update of the
  copy that runs goes on to its end. Ctrl+C, and a hard end, can cut them. `kill -9`, and each stop on Windows but Ctrl+C, can still
  leave a program of a plugin.
- **The page for today names the sections of your plugins.** They stand only in the annex of a long plan, and nothing said so. Now
  one line does, for example "Also in the annex: Week ahead".
- **Marcel remembers a no to a plugin.** The plugin stays off, and he asks again only when its file changes. Before, each plan said that it
  waits for your yes. You can say yes later: "Ask Marcel, switch on the plugin week-ahead".
- **A To Do task stands one time in the plan.** When a task waited for another person, the next run could put it there a second time.
  And a task with a date that Marcel already made in Microsoft To Do or Planner is not made again when a later run proposes the same one.
- **Marcel says "nothing changed" when that is sure.** When Microsoft did not give the dates of a To Do task in your time zone, he
  said that the task was possibly changed. It was not. Marcel now tries it again by himself before he asks you to look.
- **Two things that Marcel did not say before.** With a limit of 30 days, he tells you that a source you add later goes back only 30
  days too. In a first plan from a copy that was there already, he no longer says that he copied only the last 3 days.
- **You hear about a new version in each kind of run.** A scheduled run said nothing about it, so whoever has only such runs never heard of
  one. Now its last message has one line, one time a day, until a run with you asked the question. A run with you asks also when it found
  nothing new or had nothing to write. Some AI apps end the check for a new version too early: each run then looks by
  itself, and waits a few seconds at most. What fails there gives no message and does not stop the run. When you ask "is there a new
  version?", Marcel looks each time, and he says when he could not look. The seven quiet days start only with your answer.

## 1.2.1 - 2026-12-31

- **One very large conversation no longer stops your new mail.** Some programs send mails with thousands of tables and pictures, and
  hundreds of them can be in one conversation. Marcel could not read such a conversation in one update. He started it again each time, so
  no new mail, no calendar and no chats came into the copy, for days. Now new mail comes first, and he goes on with the large conversation
  where he stopped. The first update with this version brings what is missing. You have nothing to do.
- **Marcel tells you which conversation waits, and why.** Your plan names it one time, not each day, and says how much of it is read. Many
  with the same subject are one line with their number. Until they are complete, read them in Outlook. The rest of the plan goes on as
  usual.
- **No plan is silent about mail that Marcel did not read.** When an update had no time for some folders or conversations, each plan says
  how many, for as long as it is so. New mail can be missing then. A long plan says it on its first page. Marcel also looks into your
  mail folders live and only reads, the folders with new mail first. The plan names what he did not look at.
- **What is urgent comes first on the first page.** Marcel now chooses its rows in each plan, what is due today or tomorrow first.
  With fewer than 20 open items, the program chose them by date, and an urgent new item could stand only in the full plan below.
- **Long automatic mails are read much faster.** An invented mail of 3 MB with tables inside tables took more than two minutes, and now
  less than a second. A mail that is still too heavy comes as plain text. Its tables, links and pictures are then not in the copy, and
  the note says so.
- **A reply draft keeps the line above the quoted mail** when Marcel changes the text of the draft. A draft that lost it before does not
  get it back.
- **An update ends by itself, in time.** What it did not reach waits for the next one. When an update must be stopped all the same,
  Marcel says what he was reading, for example "your mail, at 3/40".

## 1.2.0 - 2026-12-30

- **A backup of what Microsoft 365 does not hold.** "Ask Marcel, make a backup" writes one zip with your items, the memory, your
  plugins and your notes of this week. No sign-in key, no copy of your mailbox and no yes for a plugin goes in. A file with a line that
  looks like a key or a password stays out, and Marcel names it: this finds common forms only. The zip has no password. It also
  holds older texts of your lists of people and words, and the addresses of people and the words that you deleted. In a folder that
  OneDrive or another known cloud copies, he asks first, each time.
- **"Ask Marcel, put my backup back"** shows what is in the zip and what is here now, and changes nothing before your yes. Then it
  makes a backup of the present data and moves the present files to an archive folder. Each plugin that comes back waits for
  a new yes. When the computer stops in the middle, the next command puts the old files back. The next run looks at the last
  14 days, and it says that older mail since the backup can be missed. The lists of people and words go on as before: new facts come in, and what you deleted stays out.
- **A long plan starts with one page for today.** When the plan has more than 700 words, the file starts with a page of at most 700:
  what to do now, what to decide (at most ten), the meetings of today, your notes to self, and the team. Marcel gives an advice for each decision.
  Only when the program has to choose the rows alone, by date, there is no advice.
  Each item is there one time. The full plan stands below it, under "Annex", as it was. The page gives the count of all that is
  only in the annex. A short plan stays as it is, and "Your notes" stays the last section. The page goes away when the plan has 500
  words or less.
- **One open text for each chat.** Three points for one colleague came as three texts for Teams. Now they come in one text, with a
  number for each point. A private and a group chat, a point on a person, on pay, health or a conflict, and a text for a person
  outside the company stay apart. A text of yesterday that you did not post comes back in the file of today with your words.
- **If you made a short first page yourself,** with a rule plugin for example, switch that plugin off: you would get two pages.
- **Your own notes in the plan are safe from the text of a mail.** When Marcel put a line "## Your notes" of a mail into the plan, the
  next run took it for the start of your notes: they moved down under a copy of the old plan, and that copy grew each day. In two rare
  cases, notes were lost from the plan: after you changed the heading of the section and put a mail with that line into it, or
  below a block of code with no end. The file `plan-before.md` of that run still has them. In a plan that this version writes, a
  line of a mail no longer moves your notes. An older plan with such a line can get one last copy of the old plan in your notes at
  the first run: delete it there one time.
- **A preparation can stand one time in the plan.** From the second day on, it came twice: as a preparation, and as its draft in your
  calendar. Marcel now names the draft that a preparation belongs to. When he names none, both stay: no draft disappears.
- **A block that moves says so.** The plan is written before your yes to the changes, so a moved block stood at its old time with no
  word. Now its row says that this run asks to change its time. The new time is in the list of changes.
- **"Remove Ask Marcel" asks before it changes anything.** Marcel could switch off the background update first, and ask then.
- **The plan says "Plugins: none"** when you have no plugin, and no longer speaks of a receipt.
- **No news gets lost without a plan.** When Marcel read your new mails and made no plan, he could close the run, and the next plan did
  not name them. The program refuses that now. When you want no plan, say so: Marcel puts the open points on your list, and the next plan gives your reason.
- **Clearer words.** A sign-in no longer promises a browser window on a computer that has none. An answer that belongs to another
  question is no yes. The line above the quoted mail in a reply is the one of the tool, and never comes twice.
- **An item can change its kind.** An `update` of `items` makes an action a decision, for example, and the item keeps its number and its
  history. A closed item keeps its kind.
- **Ask Marcel notices a new team, group, plan or notebook, and asks one time if it shall go into your copy.** Without your yes, nothing of it is
  copied. After a no, nobody asks again. New sites that belong to no team of yours are only a number, because some are open to the whole company:
  "show the new sites" gives the names. It asks only about the kinds that you copy already. New command: `new-places`. The sync tool of
  the package is version 0.8.0 of ask-marcel-office-sync: as a rule, it looks one time a day, and what it finds at the first look is not new.
  That was tried with invented data only, not yet with a real account. Your answers are in a backup too. When you put one back, your answers from after it stay as well, so nobody asks again.
- **A new channel of a team that you copy, and a new library of a site that you copy, come in by themselves.** The plan names them in one
  line. What you left out stays out.

## 1.1.0 - 2026-12-30

- **Marcel offers to build a plugin** when you ask for something that will come back, for example "I need this every Monday".
  He answers first, offers one time in a conversation, and remembers a "no". He tries the rule on your real data with no change, shows
  the full text, and saves it only after your yes. He writes rules only: they start no program. In a scheduled run, or in a mode
  of the AI agent that skips questions, there is no offer and no yes.
- **Ten plugins that everybody can add,** for the week, meetings, requests and holidays. "Ask Marcel, add the plugin week-ahead"
  shows the whole text and asks for one yes. The texts are inside the program: nothing is downloaded. `plugins --catalog` lists them,
  and `plugins --catalog <name>` lays one ready. The rows that you filled in stay when a new version has a new text, and a plugin
  that you have is never changed without your yes.
- **Your yes counts for exactly the text that you saw.** `plugins --draft <name>` checks a plugin text in the new folder
  `plugins-draft/` and gives a fingerprint. It warns about the usual forms of a password or a key, about signs that nobody can see,
  about words far behind empty space, about a plugin of this name that you switched off, and about a change that you did not see.
  `plugins approve <name> --shown <fingerprint>` puts this text in place and switches it on, or refuses when one letter changed.
  A plugin that is on works until the yes to its new version.
- **Marcel notices a request that comes on a second day.** In a daily plan, he keeps a few words, two dates and a count for each extra
  request, for 30 days, never the text of a mail. After a simple question he keeps nothing.
- **The right weekday in an answer.** `paths` gives `ownerNow`: the day, the weekday and the hour of the owner, with the time zone and
  where it comes from. `paths --tz <zone>` gives it for a zone that the agent knows. `weekdays` lists the days of the last week and of
  the next two. Before, a small model calculated the weekday, and it was wrong.
- **A file over its limit can stay as it is.** You say yes one time, and `check --accept <file>` remembers it. The file is in the list again
  only when it is more than a quarter larger. For one file over 48 KB, no yes counts: an agent can miss its end.
- **On Linux and Mac, a plugin that starts Ask Marcel stays on after a change between the normal zip and the zip for Bun.** The program
  compares the files, not only their names. On Windows, the command in the plugin must change, so it needs a new yes.
- **The plan names a slow plugin.** When the plugins took 5 minutes or more, the plan and the answer at the end of a run say how long, and
  which one was the slowest. No plugin file changes.
- **The helpers find your files and your answers.** The brief of each helper gives the full place of your profile and of each page. A mail
  that you sent before a question no longer counts as your answer to it. The decision files of the helpers all have the same columns.
- **The install of the zip for Bun looks at Bun first**, before it touches an old version.
- **A draft that you did not touch no longer counts as changed by you.** The brief of the helper did not say that the greeting and the
  sign-off belong to the saved text of a draft, so Marcel could learn a wrong habit from the difference.
- **A block of tomorrow is no longer in the table of today.** The plan showed a preparation or a follow-up of another day under today, with
  only its hour. Now it is under "Later this week" with its day. For a day that the plan does not show, `plan` refuses the text and names the block.

## 1.0.1 - 2026-12-29

- **No decision gets lost between two helpers.** The helpers that search or write at the same time shared a few files, and one
  could write over the rows of another. Now each one has files of its own, and the main run joins them. The main run also
  knows which parts of a research result to open.
- **The times in a mail draft are in your time zone.** The helpers did not know that some of their sources give UTC, so a draft
  could name an hour, or a day, that is wrong for you.
- **The texts name each AI agent that can start programs on your computer**, not only the Claude desktop app. Tried with
  Claude, Hermes and Kimi Code; in the last two, a first short use by one person. The install is for any agent: it asks the agent for
  its own skills folder, and names some known ones as examples. It looks for an old version in each of them. The page on scheduled
  runs says what the documentation of Hermes and Kimi Code promises, and that nobody has tried a scheduled run there.
- **The install on Windows works with each user name.** The command to unzip stopped when a folder had a letter that the code page of
  Windows lacks, for example a Japanese one.
- **A second zip for people who have Bun**, `ask-marcel-bun.zip`: one for Windows, Linux and Mac, with files that a person can read
  in place of the compiled program. It needs Bun 1.4.5 or newer. It has no signature, and the same code as the other zips. The normal zip
  stays the main download. See `docs/run-with-bun.md` of the repository.
- **An update that was stopped by force leaves less behind.** The sync tool of the package is version 0.7.0 of
  ask-marcel-office-sync. When an update was stopped by force, the next updates repair most of what it left in your copy: an old
  note goes to `_archive/`, and a note that was moved there by mistake comes back. What a stop left before this version is not found.
- **`items` refuses a field that it does not know.** An `update` with a new `kind`, or with a wrong name, answered "updated", and
  nothing changed. Now the message names the field and what the operation can hold, and the item file stays as it is. For a
  different kind, it says what to do instead. A plugin or a script of your own that writes such a field now gets this error.
- **A Linux computer without a screen:** the skill says when the sign-in and `collect` need a virtual screen, and how you
  answer a sign-in window there.
- **A new install ends with one question:** do you want only questions, or also the daily plan? Each of the two ways works at any
  time, and an update does not ask it.

## 1.0.0 - 2026-12-29

The input of `items` and of `done` changed: an older skill text does not work with this program.

### Before you update

- This is the first version with a number of its own. The two public test versions, test-1 and test-2, held `0.1.0`.
  The programs have no signature yet. The agent compares the SHA-256 of the zip with the release page, tells you that there
  is no signature, and goes on only after your yes.
- You name the skill "Ask Marcel": "run Ask Marcel", "continue Ask Marcel". The old name starts nothing. A scheduled task
  of the old version: pause it, install this version, change its sentence to "run Ask Marcel phase 1", start it again.
  A draft that an old agent makes after the move can count as a change of the owner.
- The skill, its package and its program have the name `ask-marcel`. The program is `ask-marcel.exe` on Windows and
  `ask-marcel` on Linux and Mac, and the week plan is `ask-marcel-plan-<day>.md`. Before, they had another name.
- The workspace folder is `.marcel/`. The first command of this version gives the folder of the old version this name,
  with all that is in it, and deletes nothing. A small file at the old name stops a program of the old version. A plugin that
  names the old folder waits for a new yes. The way back is in `.marcel/archive/rename-<time>/GO-BACK.md`.
- When the work folder is in a sync folder such as OneDrive, update on one computer first, and let the sync end before the
  next computer.
- `plugins approve <name>`: a plugin is on only after the owner's yes. The yes covers the plugin file and each file that
  its command names. A new plugin, or one with a change, waits: `plugins` gives it in `waiting`, `check` in
  `waitingPlugins`, and no command reads or starts it. After this update, each plugin that is there waits one time.
  A `warning` says that no program file of the command was found. `done` names a plugin that changed after the yes.
  A plugin whose command names the program of Ask Marcel stays on after a later update: the new program counts as covered,
  because it is the one that runs. Any other changed file of the plugin still waits for a new yes.
- `store-setup` and `collect` give the time zone of the profile to the store, so an existing store on a server in UTC files
  new items under the owner's days, to the east and to the west. A store that names no zone gets no other one before one
  update in its old zone: `zoneKept` in the output says so one time, also in a folder that a Mac and a Windows computer use
  in turn. When a store gets another zone, `zoneChanged` says one time that older notes can keep the day of the old zone.
  Update Ask Marcel on every computer that uses the folder before you change the time zone: an older version on the same
  folder can still lose chat messages after a move to the west. The header of the plan gives the lines on the zone to the
  owner.
  They wait there until a run with an updated store wrote its plan and closed, so a collect that fails, a run that stops
  and a run with nothing new lose none.

### New

- **The background update.** After your yes, a job in the scheduler of the computer updates the copy in the hours that you
  chose, also when the AI app is closed: mail, calendar, chats and To Do tasks each 30 minutes, everything, with Planner,
  each 2 hours. It uses no AI, and it changes no mail, no event and no task. For slides in a mail, it puts a copy in your
  OneDrive for a short time, in the folder `.ask-marcel-temp`; when the delete fails, the copy can stay. When the copy is
  fresh, a plan asks only for mail, calendar, chats and tasks. The plan says it when the update stopped working. "Ask Marcel,
  pause the background update" and "Ask Marcel, switch off the background update" stop it. Before you delete the program, say
  "Remove Ask Marcel": else the job can go on.
- What was seen of it: the set-up and a first update, on one Windows computer. Not yet: a whole day, Linux and Mac, and the window
  for the sign-in, which can open by itself about once a day.
- Ask Marcel offers to make the plan each morning by itself, in an app that has scheduled tasks.
- "Ask Marcel, sign in" and "Remove Ask Marcel" are words that the skill knows.
- `update`: tells when there is a newer version of Ask Marcel, with its page and the zip for this computer. It installs
  nothing. At most once a day, `paths` starts a check of one small file on GitHub in the background. The request says
  nothing about the user. `--skip`, `--off` and `--on` keep the owner's answer. `VERSION.json` has the new field `release`.
- The skill text: a run asks one question about a newer version at its end, and a simple question gets one line after its
  answer. A scheduled run says nothing. The new `references/update.md` has the words.
- The skill answers one question about mail, files, calendar, tasks, people or Teams, or makes one mail draft, with no
  name, no work folder and no run. A run starts only when the name comes with an order to run or to make the
  daily plan.
- The skill text: the tasks, the calendar drafts and the mail moves go through `write plan`, one yes and `write apply`,
  and `write undo` puts them back. The run no longer starts these commands of the write tool itself. The clean-up
  question and the question of the batch are one question, the last of the run: phase 1 does not ask it or write it.
  An attachment, a mail mark, a series and an assignment with a notice keep a question of their own. The new
  `references/write-help.md` tells what to do with a command that is off and with each line that is not done.
- `write plan`: the tasks, the calendar drafts and the mail moves of a run in one batch, with a dry run of each line and
  a table for the owner. It changes nothing in Microsoft 365. A delete, a remove, a notice to other persons and a
  series are refused. `tidy` deletes a batch after 30 days. The batch has the start of the collect, and the time `last`
  of each move. Two plans of the same second give two batches: the second one gets the next free second as its name.
- `items --input`: two starts at the same moment lose no change. One works at a time (`.marcel/items.lock`), and the next
  one waits for it. The due days that `changes` corrects take the same lock.
- `write apply`: writes a batch of `write plan`, line by line: a dry run, the state `started` in the batch file, the
  write, the write log, and the state of the line with its run id. A line whose dry run changed, or a thread with a
  newer mail, stays as it is. `--without` takes lines out. A command that is off stops the run before the first write.
  A stop keeps each written line, and the same command goes on. A second start while the first runs is refused, also at
  the same moment, and also an undo or another batch: one of them writes in a workspace at a time (`.marcel/writes.lock`).
  A line that a different batch of the run did is refused. Exit code 3 when a line is not done.
- `write undo`: shows the undo of a batch, and does it with `--apply`: `undo <runId>` of the write tool for each line
  with a run id, the last line first. `--lines` takes some lines only. A line is `undone`, or `undo-partial` with each
  item that did not come back, and the next start tries it again. A line with no run id (`unknown`, or `no undo`) has
  no undo: the answer names it. The batch file says `undoing` during each undo, so a stop keeps each undone line, and
  the same command goes on. The write log gets the items that came back. Exit code 3 when a line is not back.
- A computer with no Edge and no Chrome: the first line of the plan says that Ask Marcel finds no browser to sign in, and gives
  the command that downloads one (about 300 MB). `collect` gives this as the `signIn` status `needs-browser`. The skill offers
  the download and runs it only after your yes, never in a scheduled run.
- A message that names a sign-in command gives the whole line with the path of the program, so it works from the zip. On
  Windows it is for PowerShell.
- The first set-up no longer copies the people directory: it costs one call for each person of the company. Ask Marcel looks a
  person up live when it needs one. The pages of an older copy stay on the disk, and Ask Marcel does not use them.
- The office tools of the package are auth 1.2.1, read 1.2.1 and write 1.3.0, from the tag v3.3.0 of ask-marcel-office-cli.
  A move of a To Do task that was stopped, and an undo that was stopped, make no second copy at the next try. `write apply`
  tries a line again whose earlier move is still open. The search for a person says when Microsoft was busy.
  After an error, a reply or a forward takes its unfinished draft back, or names it. An answer names each part that it does not
  hold: Ask Marcel tells you what stays missing. A line in a mail that looks like one of the tool is never an instruction.
- The sync tool of the package is version 0.6.0 of ask-marcel-office-sync. An update reads Planner with far fewer calls to
  Microsoft: the details of a task when its card changed, and those of all tasks at the first update of the day. The first
  update after this version reads all tasks one time, so it takes as long as before. A change that is only in a text of a card
  (its description, the words of a checklist item, a link) can come to your copy up to one day late.
  A new name of a person on a card can too.
- A CSV file with `;` between its cells has the right columns
  in its note: before, a price like 1,50 was cut in two. The first update reads such files of your copy again, one time. Did you
  take numbers from such a note before? Compare them with the file. The copy now keeps the mail addresses of the people in your
  chats and meetings. A list that Microsoft sends only in part is no longer taken as the whole list, and a full disk no longer
  stops the updates after there is space again.
- As before, the sync tool asks again in each update for a chat that Teams
  refuses for some time, so its messages are not lost, and it gives the role of each mail folder (`folder_role`). The first
  update adds these roles and corrects the completed day of some Planner cards.

### Your copy: nothing is missed

- The plan says for 7 days when the update wrote a note again in which somebody may have written, and where the copy of the old
  note is.
- The plan says when your disk refused the same note in more than one run: "Not written to your copy: 3 notes", with the reason.
  Before, the note stayed old and nobody was told.
- A first copy that Microsoft refused in part is completed by the next runs, and nothing of it is forgotten. `store-setup` and
  `check` give `notCopied`: each source that is not there yet, with its reason in plain words. `check` is not ready while the
  mail is missing, and a run with no mail yet makes its plan from the other sources. Before, the first refusal ended the
  set-up, and a second one replaced the list of what you asked for. A store that already has such holes gets them with the
  next `collect`, one time. A set-up that another sync, a crash or a program that did not start kept from its sources is
  asked for again in the next `collect` too.
- Each plan says which sources of the first copy are not there yet, and why. With no calendar in the copy, the plan says
  that, and no more "No meeting and no block today". A source that Microsoft refuses for good, for example a calendar that is
  switched off for the account, is named by one plan, and the runs go on without it.
- A copy with no mail, for example of one site or of your teams only, gives its news and its plan in each run. The plan says that
  your mail is not in the copy. Before, each run with such a copy stopped with an error. `plan` then prints `cleanUp` as
  `none: the copy has no mail`, and `diff` names a draft that it cannot compare as `no-mail`.
- A copy that an older version made can lack a place that Microsoft refused at that time: the older sync tool left it out and
  told nobody. The plan says this one time, names the kinds (sites, Loop workspaces, lists, notebooks, plans, Teams, group
  inboxes), and gives one command that reads the lists again. Ask Marcel runs it only after your yes, because it takes every
  place of these kinds, also a whole place that you deleted from the copy. A part that you deleted inside a place stays away.
- A set-up with every team (or site, list, notebook, plan) that stopped before the sync tool wrote down the question is asked
  for again. Before, one team in the copy was enough to forget the others.
- A wrong name in a set-up no longer holds the other sources, and the next plan names it. `check` gives `copyFrom`, the first day
  that the copy holds.
- `store-setup --team North --team South` copies the two teams, with one run of the sync tool for each name, and a wrong name
  holds nothing else: `--mailbox --team Nroth` brings the mail at once. Before, only the last
  one came, with no word. The same is true for each flag that names one source. When the sync tool refuses a command line,
  `lastLine` gives the reason and not the end of the help text.
- `notCopied` says at once that Ask Marcel did not find a name of the set-up, or that more than one chat has it. Before, it said
  that this source comes by itself.
- When only a name of a set-up failed, the older days and the other sources that came count as copied: `copyFrom` is right, and
  the next set-up hides no change in them.
- When a whole set-up failed, a source that it brought all the same loses no change after the next set-up. Its older items are only
  counted, and one that can be older or new is shown with a mark.
- When you ask for older days and the set-up cannot begin, for example because another copy runs, the next run offers it to you
  again, until you answer. `check` gives it in `setUpAgain`. Before, nobody said that these days did not come. Such a set-up also
  never copies the people directory again.
- `store-setup` no longer says that you must run it again when your copy already has the days that you asked for.
- When Microsoft refuses your own mail, calendar, tasks or chats, the plan no longer says to ask its owner for access.
- A source of the set-up that comes some days late is news from two days before the set-up on, and its older items are
  counted. Before, a second set-up made all of it a silent baseline, so a mail or a meeting of these days was in no plan.
  An item that can be older, and that nothing proves, is shown with a mark.
- When the owner adds the chats to the store, the messages after the last closed run are news. Before, each note of that first
  copy was in the baseline, also the messages of the same morning.
- `changes`: a full chat or channel that you cannot open is told in a plan, also when nothing else is new. Before, such a run
  made no plan and closed, and the chat was then never told. `.marcel/no-access-untold.json` keeps the ones that you did not
  hear of yet, also when nobody continued the scheduled run that named them. The places that an older version knew are named
  one more time. One that gave you access and refuses again is told at once, not after 30 days. Two chats or channels with
  one name are told each, when the store gives their ids, in one line with their number.
- A source of the store that fails as a whole (for example the chats) is in the header of each plan while it fails, with its
  reason and since when. `changes` gives it in `failedSources` and in the digest, and `nothingNew` is false when the last
  plan does not say it, or says it for more than a week. The program keeps this in `.marcel/failed-sources.json`.
  When the chats work again, the digest gives the time up to which they were read, until a run that had it closed, so the
  messages of the time in between are triaged. A gap from before this version is not known, so it is not repaired.
- A library, a Teams channel or a chat that fails as a whole is named in the same way, or its source when all its parts fail
  for one reason.
  The plan gives the reason in plain words, at most five lines and then a count, or one line when nothing was updated.
  A word in the name of a source, or in the path of the copy, never gives the reason: a team "Busy bees" with a damaged
  record is not "Microsoft is busy". The line says what you do.
- The plan says it when Teams does not give the list of all your chats. An update names this one time only, so the line stays
  until you saw it.
- The plan names a mail folder, the folders inside one, and the list of your meetings when an update could not read them.
  Before, nobody was told. A part that this version does not know has a line too.
- A chat or channel that failed and then refuses you is no longer said to work again, and neither is a chat that you left.
  "The chats work again" waits until one of them does. One that `ask-marcel-office-sync` 0.3.0
  gave up, and that 0.4.0 cannot read either, has "or earlier" in its line of the plan,
  unless a later update read it.
- `changes` gives for each changed chat note which messages are new, by the ids that the change files of the store name: the
  field `messages` of the row, and the same words in the digest. Before, a run read the messages after `since`, the end of
  the last collect. A message that came while that collect ran, or in a chat that failed alone for some runs, was then in the
  store, but no run triaged it. A task of a new To Do list that changed while the last collect ran is now shown by itself.
- A mail that the store gets while a session is open, because another run updated it, is news of the next run. `changes`
  keeps a copy of the message index as it read it, and `done` makes that copy the snapshot. Before, `done` took the index as
  it was at the close, so no run gave that mail as news.
- `changes` keeps the collect of its run in `<run>/collect.json`, and the skill gives this copy to `done`. Before, a scheduled
  run could write its collect over the one of an open session, and the close of the session then hid a mail that no run told.
  Beside another run, `done` closes a collect only when it has nothing new or when a plan told its news. `tidy` keeps
  the folder of a run that can still be closed.
- A close "by mail" while the mail is not in the copy says so, and what to do.
- `changes`: a To Do list that is copied for the first time gives one line in the digest, with its name and the number of
  its open tasks. Its older tasks are not news one by one. When two lists have one name, the line gives this name and not the
  name of the folder (`Tasks-4f1c09ab`). The count of the older items of a source that came late does the same.
- `changes`: when the sync tool 0.4.0 separates two teams with one name that 0.3.0 mixed in one folder, the old posts that come a
  second time are no news. One line of the digest names the team and their number. A post that changed after the last plan is news.
- `changes`: when the update of the copy copies old files again, or for the first time, one sentence of the digest gives their
  number and says that nothing is lost. Each file stays in the list, with a mark (`copiedAgain`), after the other changes of the day.
  This occurs above all at the first update of the sync tool 0.4.0, which adds what 0.3.0 left out.
- `changes` gives the real name of a source beside the path of a note, when its folder has another one (`Sales` for
  `Teams/Sales-4f1c09ab`): `sourceName` in the row, and in words in the digest.
- `collect`: a store of an older version now also gets the To Do lists that you made after the set-up. The first update
  corrects the due days that were one day early, and `changes` does not count these notes as news.
- A sync of the store that goes on after its `store-setup` was stopped, or that somebody started by hand, is seen by its lock:
  `check` gives `storeSync.running: true`, and no second sync starts. Before, `check` said that its process is gone, and the
  next sync ended with a text that tells the owner to delete a file.
- After a restart of the computer, another program can have the process id in the lock of the store. `check` and `collect`
  then no longer say that a sync runs, for a lock of `ask-marcel-office-sync` 0.4.0 or later.
- `changes`: a change file of the store with no text counts as damaged. Before, a changed card, task or group thread was then
  left out of the news. The same is true for a file with a damaged line, except a cut end of the last line: the next update
  gives that row again.
- An update that could not write its problem file, as with a full disk, no longer means that each failed source works again.
  A cut last line in that file, after an update that was killed, is no longer told as a line that was not read.

### The plan, your drafts and the news

- The plan says in plain words why the last try for a source of a set-up brought nothing: "Ask Marcel did not find it. Look at
  the name, then ask for it again." Before, it showed the text of the sync tool. The output of `collect` keeps that text.
- A file of a mail that Microsoft or your disk refused, and that comes one run later, is news now. Before, nobody was told,
  because its mail was no news any more.
- `collect`: looks at the Microsoft sign-in before the sources, also in a scheduled run, and renews it with no password
  when it is close to its end (`ask-marcel-office-auth login --keep-alive`). The summary has the new field `signIn`.
  With an older auth tool, or while a store sync runs, the check says `not-checked` and nothing else changes.
- `plan`: the header gives the end of the Microsoft sign-in, from the field `signIn` of `collect`. When Microsoft asks for
  the owner, the first line under the title says it. A collect with no such field gives no line.
- `plan` finds "Your notes" also when the owner changed its heading (case, spaces, level, "Notes", "My notes"), and
  names each section of the old file that the new one does not have (`leftOut`).
- `plan`: a private, personal or confidential event shows its subject and the note of the agent, as any other event.
- `diff` follows each draft until the owner sends or deletes it. Before, it read the last snapshot only, so a draft that
  was still unsent when the next run ended was never compared with its sent mail. The first `diff` after this update
  can give the facts of many old drafts. A draft that the store does not have is `draft-missing`, no more
  `draft-deleted`: a gap of the store looks the same. `notCompared` names a draft from before the size limit of the
  store, or with a note that cannot be read.
- `diff`: a new fact, `draft-recipients`, names the persons whom the owner added to a draft, removed from it, or moved
  between To and Cc.
- `diff`: a mail with a heading in its text is compared in full. Before, its text ended at the heading, and a later mail of
  the thread was compared with the text of another one, so the learn loop could give you an edit that you did not make.
- `diff` compares the words of a draft, not its formatting: bold or italic text, the marks of a list, a heading, spaces
  and a link that shows its own address give no fact. The signature is also found in bold, and a line of the text that
  starts with the owner's name does not end the text.
- `diff`: the text of a message ends where its quoted part starts, for a store that keeps the quoted part. The line of
  ids of a message is no longer an added line of the owner, so `draft-sent-as-drafted` can occur again.
- `changes` and `diff` know a deleted mail or draft by the role of its folder (`folder_role` of the message index), in each
  language of the mailbox and in a folder inside Deleted Items. A store of ask-marcel-office-sync 0.3.0 or older has no
  roles: there the name "Deleted Items" decides, as before.
- `changes`: the mails that leave Deleted Items for good are one count (`emptied`) and one line of the digest, not one
  owner change each. A mail that the owner deletes from another folder is still an owner change.
- `changes`: a mail with two copies (the owner wrote to himself, or to a list that he is on) is no longer a move of the
  owner in each run. `diff` looks at each copy of a mail before it says that a move was changed.
- The skill text: an ask that the owner sends in a Teams chat gives a `waiting` item and a row in `follow-ups.md`.
- The skill text: the researcher reads all the cards of a Planner plan with `list-plan-tasks`.
- `plan`: an `otherMoves` entry out of the Inbox refuses the text file. A thread that stays cannot move too.
- "What is on my calendar today?" is about the day of the owner. Before, a single question took the day and the hours of the
  computer, so with a computer in another time zone a meeting could be missing. `check` gives the owner's day and hour in the new
  field `ownerNow`, and the office tools get the owner's zone from the work folder. The plan was right before too.
- The plan names each plugin that is off, why, and what to say to switch it on. `collect` gives it in `waitingPlugins`.
- `plan`: the header no longer names `write` as a missing command.
- `changes`: a Planner card whose note `ask-marcel-office-sync` 0.4.0 writes again, to correct its completed day, is
  not news. A card that changed in the same update is.
- `changes` corrects one time the due days in `items.json` that the store read one day early. An item that somebody changed
  after it was made stays, and the digest asks to check it.
- `changes`: a group thread note that the store update only wrote again is not news. `extensionBaseline` counts it.

### The commands of the program

- `people`: a list of the 150 persons with whom the owner has the most contact, in `.marcel/memory/people.md`, counted from
  the mail, the meetings and the chats of the last 90 days. The title and the manager of colleagues come from Microsoft 365, at most 40 look-ups on one
  day, and a few questions on rooms and groups before them. The owner can change, add or delete a line: the program never
  writes over it. When it does not know the table for sure, it changes nothing and names the line.
  With `--input`: the company and the role that a mail shows, the word of the owner, and two addresses of one person, joined
  or split again. A role is a guess until the owner confirms it.
  Meeting rooms and groups are not in the list. A line that can be a shared mailbox stands at the end. `ignore` takes out
  what the owner calls no person, and it does not come back. Lines that an earlier test version wrote correct themselves.
- `words`: what the short forms and the project names of the company mean, in `.marcel/memory/glossary.md`, at most 200.
  It finds words that are in 3 notes or more. A meaning goes in only when a note of the copy has it in the same words, or
  when the owner says it. The owner can change, add or delete a line.
  Codes of programs (EDI messages, names of files) are no words. With each word, it names a note that explains it, when there is one.
- `items`: a `close` with `done` needs `by` (`mail`, `chat` or `other`). `by: "mail"` needs a proof: a sent mail of the
  owner after the ask, in the thread of the item, or the mail that `sent` names. A draft is refused. `chat` and
  `other` need `why`. The command takes `--store`.
- `items`: the keys `chat`, `chatMessage` and `recording`. One same `chatMessage` is the same item. One same `chat` or
  `recording` is not. An older `items.json` stays readable.
- `changes`: a line of the write log can name a task, an event or a mail by its `id`. The tasks and the calendar drafts
  that the run made no longer come back as changed files, when their last change is at most 5 minutes after the write.
  A Planner card has no such time: it stays in the digest with a mark, because a colleague can have changed it.
- `write apply`: after an error, the reason of the line also gives the next step of the tool, for example where to look for an item
  that Microsoft possibly made.
- `write undo --apply` needs `--lines`, or `--all` for the whole batch.
- The command line is strict: a flag that the command does not know, a word that no flag takes, a flag with no value and
  a flag that is there two times are refused (exit code 2). `--name=value` is the same as `--name value`. Before, such
  a flag was ignored: `write apply --without=3,7` wrote the lines that the owner took out.
- `collect`: the time limit is hard. A program that the source started could keep the output open, and `collect` waited
  for its end. At the limit, `collect` now stops these programs too, and continues. After a program that ended by
  itself, it does not wait for a process that the program left.
- `collect --out <file>` writes its summary to a file, in UTF-8. The skill text uses it in place of the `>` of the shell.
- A clean-up of the store deletes no own words any more, with the new `ask-marcel-office-sync`: the question on the size limit and the line of
  the plan on the copies of notes say so.
- `check`: `store.keptSkip` names the kinds of source that `.sync-settings.json` keeps out of each prune also when that file has no
  number of days, because `ask-marcel-office-sync` 0.4.0 follows the list then too.
- `done`: an `agent` plugin that is `applied` names its `files`. `done` refuses a file that is not there, or that is
  older than the collect. The run types no count in a proof.
- `tidy` deletes a learn candidate 30 days after its `Last seen` day, not after its first day. A table with a `Date`
  column only works as before.

### The package and its release

- The program no longer reads settings files of Bun (`bunfig.toml`, `.env`) from the folder where it starts. A value for the
  program goes into the environment, as the texts say. It finds Playwright, and each package that
  Playwright asks for, only beside itself, in `bin/node_modules`.
- The zips have no version in their name: `ask-marcel-win-x64.zip`, `ask-marcel-linux-x64.zip` and
  `ask-marcel-macos-arm64.zip`. The version is in `VERSION.json` of the zip.
- Each zip has `LICENSE`, the license of Ask Marcel, and `THIRD-PARTY-NOTICES.txt`, the license texts of the libraries and
  of Bun in the program. The build stops when a text is missing or a license is not on its list.
- A release refuses an ask-marcel-office-sync whose copies of the office packages are not those of the office pin. `VERSION.json` names
  these copies.
- A release comes from a tag `v<version>`: GitHub runs the gates, builds and signs, tests each zip on its own
  system, and then makes the release public.
- `VERSION.json`: `tested` names the smoke test that each public zip passed before the release, and `run` gives the
  address of that run. A zip of another build says `not by the build`. `signer` has the SHA-256 of the subject of the
  certificate (`subjectSha256`) and the `issuer`, and no `subject`.
- `get-tools.ps1` pins the signer by that SHA-256 and the issuer, and prints no name.
- `get-tools.ps1` adds TLS 1.2 on a Windows with a fixed older list, and waits at most 15 minutes for an answer.

## 0.1.0 - 2026-12-01

The first package, for the first real run.

- One zip for Windows x64 with one folder `ask-marcel/`: the skill text (`SKILL.md`,
  `INSTRUCTIONS.md`, `INSTALL.md`, `get-tools.ps1`, `references/`, `agents/`), and `bin/` with one exe,
  `ask-marcel.exe`, which also holds the sync tool and the three office tools (`ask-marcel.exe tool <name> ...`).
  Nothing to install: no Bun, no Node, no npm.
- A `.sha256` file beside the zip. `VERSION.json` names the version, the signer, and the version and
  the commit of each tool in the zip.
- Two installs: drop the zip into an agent (a copy of the folder), or `npx skills add ask-marcel/skills`
  for the text, then `get-tools.ps1` for the exes of the same version.
- The package holds no plugin. It works with zero plugins; `references/plugins.md` gives the format.
- Commands: `plugins`, `check`, `collect`, `changes`, `done`, `tidy`, `snapshot`, `diff`,
  `store-setup`, `context-file`, `paths`, `--version`, and `tool <name>` for the tools inside the exe.
- `check`, `collect` and `store-setup` start the tools of the package (the folder of `ask-marcel.exe`)
  before the tools on the PATH. `check` names the path, the place, the version and the command of
  each tool. `paths` gives the command of each tool, for the agents that start
  `ask-marcel-office-read` and `ask-marcel-office-write`.
- One sign-in for all the tools: `ask-marcel.exe tool ask-marcel-office-auth login`. The sync tool opens no
  browser: it gets its token from auth inside the exe, as read and write do. Sign in one time before
  `store-setup`. `ask-marcel.exe token ...` answers as the token helper of auth, for the other programs
  that read the shared locator file `~/.ask-marcel/token-helper.json`.
- `store-setup` passes the Teams chats to the sync tool (`--chats all`, `--chat <name>`), and takes
  `--since-days <n>`, a window that moves with each update, in place of `--since` or `--days`.
- `store-setup --background` starts the store sync in its own process and returns at once. One sync at a time: the
  record `.marcel/store-sync.json` names the sync, a second `store-setup` is refused while it runs, `collect`
  reports `storeBusy` and starts no sync (the plan uses the store as it is, and `done` keeps the cursor), and
  `check` reports `storeSync`. After a sync that extended the store, `changes` gives what it added (older days,
  new sources) as a baseline one time (`extensionBaseline`).
- `collect` prints `endedAt`, and `done` moves the cursor to the end of the collect, not its start. A file that a
  collect writes (notes of the sync tool, plugin output) is news in one run only. A collect summary with no `endedAt` uses
  its start.
- `changes` leaves out the notes of `Picked/`: the items that `ask-marcel-office-sync get` writes for the research of a run are not news.
- The `run` line of a script plugin is split at runs of spaces, and double quotes keep one argument with its
  spaces. A quote that is not closed makes the plugin invalid ("run has a quote that is not closed").
- The folder decides: each `.md` file of `.marcel/plugins/` is a plugin, and it is on. The file name is the plugin
  name (`tickets.md` is `tickets`). A file name that is not lower-case letters, digits and hyphens with a letter first
  makes the file invalid, and the reason tells the owner to rename or move it. There is no `name` line and no
  `enabled` line: an old one is ignored. `plugins` prints `plugins`, `invalid`, `research` and `rules`.
- `kind: rule`: a rule plugin names the steps of the run that it changes (`steps`) and has a `## Rules` section, and
  can start no program. `plugins` prints the rule plugins in a `rules` list.
- `tidy` deletes a context file of `.marcel/context/` 90 days after its last change (the file time).
- `context-file --thread <conversationId>` prints the path of the context file of a mail thread and whether it
  exists. It writes nothing.
- `changes` writes `no-access.json`, the files that gave "access denied" to the sync tool since the last run, from the
  sync sections of the source reports. A line that it cannot read is in `unread`. The summary has `noAccess`,
  `noAccessUnread` and `noAccessFile`.
- Three zips from the same build: `win-x64`, `linux-x64` and `macos-arm64`. The program is `bin/ask-marcel` on Linux
  and Mac, with the mode 0755 in the zip. `VERSION.json` names `platform`, `exe` and `tested`. Only the Windows
  program has a signature. The Mac zip is not tested on a real machine. `--platform <name>` builds one zip.
- The build refuses a `.sh` file of a zip with a CR byte (a Windows line end), and names each file.
- `get-tools.sh` for Linux and Mac: a local zip only, the SHA-256 and the version, then
  `~/.local/share/ask-marcel/<version>`.
- `store-prune --days <n>`: a dry run of the size limit of the store; `--apply` does the first prune and keeps
  the limit, and `--off` removes it. Each `collect` then prunes after a store update that is done, and keeps
  the threads of the kept folders and of the context files.
- `changes` counts a mail that the sync tool pruned in `pruned`: it is not an owner change. `check` gives `store`
  (`megabytes`, `pruneDays`). `store-setup` keeps its window inside the limit.
- `items`: the open work of the owner in `.marcel/items.json`, with numbers that never change. The agent
  gives an operations file (`add`, `update`, `close`). One bad operation refuses the whole file.
- `plan --collect <file> --text <file>`: the week file is a view of the data. The code writes the counts,
  the tables, the times and the links from the item file, the agenda of the store and the collect summary. The
  agent gives only the free text. The times show in one zone (the profile, the store, then this computer). The
  days before today and `Your notes` stay, and a copy of the old file stays in the run folder. A calendar draft
  of the run (`[DRAFT] `) shows as `Draft`, not `Meeting`. Two agenda rows with the same start, end
  and subject show as one row.
- `check`: a plugin file can have 5 KB, and all plugin files together 50 KB (it was 4 KB and 40 KB). A file over
  its limit is in `overLimit`.
- `changes` reads the problem files of the sync tool (`_runs/<stamp>/problems.jsonl`), not the `_sync-report.md` files: since
  the sync tool wrote "no access: ..." in its reports, the old reader found 0 files. `no-access.json` gives each file with
  its kind of source, its day, its message id and its link (`date` is now `day`), a `whole` list of the new full
  chats and channels with no access (each one time: `.marcel/no-access-whole.json` keeps them 30 days), the lines
  that it cannot read (`path`, `line`, `why`) and `gap`. The summary adds `noAccessWhole` and `noAccessGap`. The plan
  header says how many chats or channels, and when the list can miss files.
- Each command of the sync tool that Ask Marcel starts (in `collect`, `store-setup` and the prune) gives `--keep-runs 30`.
- `changes` does not count `_board.md` as news: a prune of a done Planner task writes it again.
- `check` gives `store.keptSkip`: the kinds of source that `.sync-settings.json` keeps out of each prune.
- `plan`: a private, personal or confidential event shows its time and `Private`, with no subject and no note.
- The mail clean-up has a control in the code. `changes` writes `inbox.json`: the Inbox threads of the store at the
  end of the collect, for the folders with the role inbox in `memory/folder-rules.md`. It prints `inboxFile` and
  `inboxThreads`. The text file of `plan` takes `cleanUp` (`inbox`, `moves`, `stay`, `otherMoves`). `plan` refuses
  counts that do not agree with `inbox.json`, a group that stays with no reason, and a target that is not a folder
  of `folder-rules.md`. It prints `cleanUp` (`ok`, `missing` or `not checked: <why>`) and `inboxThreads`. The plan
  file has a "Mail clean-up" header line and a table of the proposed moves.
- The mail clean-up names threads, not counts. `cleanUp` of the text file takes `moves` and `otherMoves` (one entry for
  each thread, with a summary) and `stay` (the threads of each reason). `plan` finds the message ids in the store,
  writes `moves.json` in the run folder, and calculates the counts from it. It refuses a move with no message id, an
  Inbox thread in no group or in two groups, and the old form with counts: an old skill text cannot give a clean-up.
- No plugin is forgotten in a run. `plugins` gives the `hash`, the `proof` and `always` of each plugin, and
  `noProof` (also in `check`, a warning). `done` takes the receipt of the run, `--plugins <file>`: one entry for each
  rule and agent plugin, with the hash that the run read and `applied`, `not-due` or `failed`. A missing entry, an
  unknown name, a file that changed during the run, or a missing proof or why refuses the close (exit 1, the cursor
  stays). With nothing new, only the plugins with `always: true` need an entry. `--no-receipt <reason>` closes by
  hand. `done` writes the receipt to the run folder and to `.marcel/plugins-applied.json`. Phase 2 with no new
  collect closes the same collect again: `done` checks and writes the receipt only, and the cursor stays. `changes` prints
  `pluginsChanged` and `alwaysDue`, starts `digest.md` with the changed plugins, and writes
  `changes-summary.json`. The plan header has a `Plugins` line from the last close, and "Need to know" a bullet for
  each plugin that failed. A workspace with a rule or agent plugin and an old skill text cannot close: the zip has
  the new text.
