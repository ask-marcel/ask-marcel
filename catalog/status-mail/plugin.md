---
kind: rule
steps: triage, write, plan
---
## Rules
- On the last working day of the week, prepare one new unsent mail with the subject "Status, week of <date of Monday as YYYY-MM-DD>". On the other days, this plugin is not due.
- Triage: on that day, always list the status mail as one action that needs a draft, with no research. It is one topic group of its own.
- Write: give the drafter the items that were closed this week and the open items. The drafter first looks for a mail with this subject, or with the same Monday in another form, in Drafts, Sent Items and Deleted Items. When it is there, or the owner deleted it, make no second one, and change nothing in it.
- Four parts, at most five lines each: done, next week, waiting for others, risks. Take them from the closed items, the open items, `memory/follow-ups.md` and `memory/key-dates.md`.
- Done: only an item that was closed this week because the work is done. An item that was dropped, or that got no answer, is not done.
- Waiting for others: name the topic, not the person. The mail goes to a group. Do not write the chase date.
- Give each line a source in the context file. Leave out a part with nothing, and name that part in the plan row. Never write that there is no risk.
- Take the recipients from the newest sent mail with a subject that starts with "Status, week of". With none, leave the recipients empty. Name the recipients in the plan row, or say that there are none.
- **Proof:** the draft, or a sentence in the plan that says where the status mail is already, or that the owner deleted it.
