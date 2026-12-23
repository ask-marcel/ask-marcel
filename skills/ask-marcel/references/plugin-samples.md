# Plugin samples

One sample of each kind of plugin (`plugins.md`). Replace each placeholder in angle brackets.

`script`, file `plugins/tickets.md`:

```markdown
---
kind: script
run: "<tools folder>/tickets.exe" export --changed-since-last-run --out .auto-chef/data/tickets
output: .auto-chef/data/tickets
timeout_minutes: 10
keep_days: 30
---
## Read
- Read `index.md` and each day file newer than the cursor.

## Rules
- Alert: a customer ticket with no handler for 2 days.
- A ticket of the support team is FYI.
- Give the ticket number and one line in the plan, not the ticket text.
```

`agent`, file `plugins/meeting-notes.md`:

```markdown
---
kind: agent
---
## Collect
- With the tools of your notes service, list the notes of the meetings that ended after the cursor.
- Save each new note as `<YYYY-MM-DD>-<title>.md` in `.auto-chef/data/meeting-notes/`.

## Read
- Read each new note in full. Write the follow-ups of the owner into the plan.
- **Proof:** a plan row for each follow-up of a new note, or "no new note" in the close answer.
```

`tool`, file `plugins/order-lookup.md`:

```markdown
---
kind: tool
command: <order-cli>
---
## Research
- Tools: `<order-cli> show <order-id>` (the state and the dates of one order).
- Limits: read-only, one order for each call.
- Example: "Did order 1234 leave the warehouse?" → `<order-cli> show 1234`.
```

`rule`, file `plugins/delegate.md`:

```markdown
---
kind: rule
steps: triage, write
---
## Rules
- A topic of the map that the owner does not keep is a delegation, not an action of the owner.
- Write: a short hand-over mail to the person of the role, with the ask and the deadline.
- **Proof:** a hand-over draft or a plan row for each delegation.

## Map
| Topic | Role | Person or address | The owner keeps it when |
|:---|:---|:---|:---|
| <topic> | <role> | <name or address> | <condition, or "never"> |
```
