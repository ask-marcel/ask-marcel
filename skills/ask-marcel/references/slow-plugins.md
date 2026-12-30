# Slow plugins

For the author of a `script` plugin (`plugins.md`) that takes minutes. First find the slow one: the plan names it from 5 minutes on, and `<collect-file>` has the `seconds` of each source. Then let its program export less, for example only the new days. Only when that is not enough, use one of the two lines below, or both.

## 1. `every_hours`: not in each run

`every_hours: 6` in the front matter lets the plugin rest. `collect` starts it only when its last run began 6 hours ago or more. The value is a whole number from 1 to 168 (one week). Without this line, a plugin runs each time.

- While it rests, the plan uses the files that it wrote before, and says so: "Not asked again: **sales-report** (data as of 08:10, next after 14:10)". It is in `restingPlugins` of `collect`, not in `sources`. It is no failure, and the exit code does not change.
- For once a day write 20, not 24. Only 10 minutes too early count as on time. With 24, the plugin rests one day too long when a run starts 11 minutes earlier than the day before, and on the day when summer time begins.
- The hours count from the last run of the plugin, not from midnight. With 20, a run at 15:00 lets it rest until 11:00 of the next day: a plan at 08:00 then uses the files of the day before. When the morning plan needs new data, write fewer hours, for example 12.
- It helps only an owner who runs more often than that. With one run a day, a plugin with `every_hours: 12` starts in each run.
- After a failure, the next run tries it again. After a stop at its time limit it rests, because each run would wait for that limit again: set `timeout_minutes`, or export less.
- A new yes for the plugin, or `collect --complete`, starts it at once. When the owner asks for new data of this source now, use `--complete`.
- Do not use it for a source where some hours matter, such as alerts.

## 2. `side_by_side`: beside the others

`side_by_side: crm` in the front matter lets the plugin run at the same time as the others. The word names what it shares: a site, a sign-in or a browser profile. Lower-case letters, digits and hyphens, with a letter first.

- Plugins with the same word run one after the other. The plugins with no word are one line too, as without this page. The lines run beside each other, three at most.
- So one slow plugin with a word already runs beside all the others. First look at the others: does one of them use the same site, sign-in or browser profile? Give both the same word. Else the site can refuse one of them.
- Every plugin that starts a tool of Ask Marcel (`ask-marcel tool ...`, `ask-marcel-office-...`) gets the word `microsoft`: they share one sign-in and one copy.
- A plugin that reads the files of another one needs the same word. They run in the order of their names. Plugins with no word have no fixed order.
- Two plugins that write one temporary file in the workspace need the same word, or file names of their own.
- When two plugins have the same `output` folder, or one inside the other, they never run together, whatever their words are. All plugins of the two words are then one line.
- `timeout_minutes` counts from the start of the plugin. One that fails or is stopped does not touch the others.

## 3. Its files are news

- News is a file with a time after the cursor, also from a plugin that rests now. A run that was not closed loses nothing.
- The program must put each file in its place before it ends. A file that comes later with an older time (written beside its place, then moved) is never news.
- Use `keep_days` only with more days than the plugin rests.

## 4. The owner's yes

A new line is a change of the file, so the plugin waits for one new yes. Put all new lines of one plugin into its text in `.marcel/plugins-draft/` first, and check it with `plugins --draft <name>`. Then show it and ask (`plugins.md`, section 1). A yes holds for one text, so each plugin gets its own yes. A version of Ask Marcel that does not know the line runs the plugin as before.

## 5. Problems

| Problem | Fix |
|:---|:---|
| "every_hours must be a whole number from 1 to 168" | Correct the value. |
| "a rule plugin cannot start a program: remove every_hours" | A `rule` plugin does not run. Remove the line, also a `side_by_side` line. |
| "side_by_side must be a word of lower-case letters, digits and hyphens, with a letter first" | Correct the word. |
| A plugin fails only when others run | It shares something with one of them. Give both the same word. |
| It runs each time | Its last run failed, or `.marcel/plugin-times.json` cannot be written. |
