# Slow plugins

For the author of a `script` plugin (`plugins.md`) that takes minutes. First find the slow one: the plan names it from 5 minutes on, and `<collect-file>` has the `seconds` of each source. Then let its program export less, for example only the new days. Only when that is not enough, use the line below.

## 1. `every_hours`: not in each run

`every_hours: 6` in the front matter lets the plugin rest. `collect` starts it only when its last run began 6 hours ago or more. The value is a whole number from 1 to 168 (one week). Without this line, a plugin runs each time.

- While it rests, the plan uses the files that it wrote before, and says so: "Not asked again: **sales-report** (data as of 08:10, next after 14:10)". It is in `restingPlugins` of `collect`, not in `sources`. It is no failure, and the exit code does not change.
- For once a day write 20, not 24. Only 10 minutes too early count as on time. With 24, the plugin rests one day too long when a run starts 11 minutes earlier than the day before, and on the day when summer time begins.
- After a failure, the next run tries it again. After a stop at its time limit it rests, because each run would wait for that limit again: set `timeout_minutes`, or export less.
- A new yes for the plugin, or `collect --complete`, starts it at once. When the owner asks for new data of this source now, use `--complete`.
- Do not use it for a source where some hours matter, such as alerts.

## 2. Its files are news

- News is a file with a time after the cursor, also from a plugin that rests now. A run that was not closed loses nothing.
- The program must put each file in its place before it ends. A file that comes later with an older time (written beside its place, then moved) is never news.
- Use `keep_days` only with more days than the plugin rests.

## 3. The owner's yes

A new line is a change of the file, so the plugin waits for one new yes. Write all new lines into all files first, then ask one time. Never write a line without his yes. A version of Ask Marcel that does not know the line runs the plugin as before.

## 4. Problems

| Problem | Fix |
|:---|:---|
| "every_hours must be a whole number from 1 to 168" | Correct the value. |
| "a rule plugin cannot start a program: remove every_hours" | A `rule` plugin does not run. Remove the line. |
| It runs each time | Its last run failed, or `.marcel/plugin-times.json` cannot be written. |
