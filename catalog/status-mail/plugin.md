---
kind: rule
steps: write, plan
---
## Rules
- On the last working day of the week, prepare one new unsent mail with the subject "Status, week of <date of Monday as YYYY-MM-DD>". On the other days, this plugin is not due.
- First look for a mail with this subject, or with the same Monday in another form, in Drafts, Sent Items and Deleted Items. When it is there, make no second one, and change nothing in it.
- Four parts, at most five lines each: done, next week, waiting for others, risks. Take them from the closed items, the open items, `memory/follow-ups.md` and `memory/key-dates.md`.
- Done: only an item that was closed this week because the work is done. An item that was dropped, or that got no answer, is not done.
- Waiting for others: name the topic, not the person. The mail goes to a group.
- Each line needs a source in the context file. Leave out a part with nothing, and name that part in the plan row. Never write that there is no risk.
- Take the recipients from the newest sent mail with a subject that starts with "Status, week of". With none, leave the recipients empty. Name the recipients in the plan row, or say that there are none.
- **Proof:** the draft, or the sentence "the status mail is there already" in the plan.
