# The learn loop

The run learns on two paths only. These two paths give the best signal. Path 1 is the owner's correction during the run. Path 2 is the diff of a draft against the mail that the owner sent.

## 1. The two paths

| Path | Source | When it becomes a rule |
|:---|:---|:---|
| 1. Correction in the session | The owner corrects an output of the run during the session | At once, with its date and its cause. No counter. |
| 2. Draft against sent mail | `diff` compares each open draft of the snapshots with the mail that the owner sent, or finds that the owner deleted it | After the three guards (section 6) |

Mail moves are learned as move rules (section 5, and `writes.md`, section 8). Not learned yet: To Do and Planner tasks, calendar drafts, documents, plan rows and decision questions. The run does not compare them and does not count them.

## 2. Path 1: a correction in the session

When the owner corrects an output during the session, it is a confirmed rule at once. Write it to the right file (section 7) in the same session, with its date, its cause and "last used: <today>". Apply it to the current output. When one line is not enough for it: `offer.md`.

## 3. Snapshot (path 2)

At the end of each run, write the input file `<run>/snapshot-input.json`:

- `signature`: the first line of the owner's signature.
- `drafts`: the objects of each drafts file of the drafters and the document builder (`agents/drafter.md`, "Drafts file"). For a draft that the main run wrote itself, add the same fields: `id`, `internetMessageId`, `subject`, `to` and `cc` (all the addresses, from a read after the last write), and `text`: the whole text, with greeting and sign-off, each paragraph on its own line, with no signature and no quoted mail. `diff` compares the lines: one that is missing here counts as an edit of the owner.
- `moves`: for each proposed move, `key` (the `internet_message_id`), `subject` and `folder`.

Then run `snapshot --collect <collect-file> --input <run>/snapshot-input.json`. It saves the drafts in `learn/snapshots/<stamp>/`, and refuses an input with a missing field. A second snapshot in the same run replaces the first: run it again after each later update of a draft, or `diff` shows your own change as an edit of the owner.

## 4. Diff (path 2)

At the start of each run (step 4), before any draft is touched, `diff --collect <collect-file>` compares each open draft of the snapshots with the store now. It follows a draft until the owner sends or deletes it, also over many runs. It writes plain facts to `<run>/learn-facts.jsonl`, with no model:

- `draft-changed`: the draft of the last snapshot is unsent, and the owner changed its text. An older draft that is still unsent gives no fact.
- `draft-sent`: the owner sent it with changes. `draft-sent-as-drafted`: the owner sent it with no change, so the form was right.
- `draft-deleted`: the draft is in Deleted Items: "no answer wanted".
- `draft-missing`: the store does not have the draft. It can be a gap of the store, so it does not mean "no answer wanted". Look for it: `ask-marcel-office-read get-mail-message --message-id <id> --select id,isDraft`, then Sent Items and Deleted Items by subject. Still a draft: keep the item open. Sent: close the item. In Deleted Items: "no answer wanted". Nowhere: keep the item open, and ask the owner.
- `no-sure-match`: two drafts have the same subject and recipients. Check them by hand before you trust a match.
- `draft-recipients`: the owner added, removed or moved persons in To and Cc. It comes beside the fact of the text. The store has no Bcc. These are no pattern: the same name in `added` and in `removed` (one person with another address), the owner's own address, and a group that the owner opened into its members. A pattern ("this person is always in Cc for this customer") is never a rule by its count: section 6, guard 1.
- `move-changed`: the owner put a proposed move in a different folder.

With `ok: false`, or `Mailbox` in `failedSources`, the copy is old: run no `diff`.

`diff` prints `notCompared` for a draft that it can say nothing about: `pruned` (the size limit of the store can have deleted the sent mail), `unread` (its note cannot be read) or `no-mail` (the copy has no mail). It is not a deleted draft: when its item is still open, look for the mail as for `draft-missing`.

The first `diff` after an update of the package can give many facts of old drafts at once, also of recipients: before the update, `to` and `cc` of a reply to all could miss persons, so an `added` person of that run is no pattern. Use the other facts for the learn loop, and tell the owner only what changes an open item.

A draft fact gives the lines whose words changed, removed and added, up to the signature. Bold text or another mark for a list is no change. A new order of the same lines gives no fact. `snapshot: null`: no earlier run kept a snapshot, skip path 2. Noise to drop: the changes that the run made after the snapshot.

## 5. From facts to rules (path 2)

1. An agent reads the facts and writes one **candidate** for each pattern: the pattern in one sentence, one short example (before → after), the two dates, a counter.
2. Candidates live in `learn/candidates.md`, one table: `First seen | Last seen | Output | Pattern | Example | Count`, with each date as `YYYY-MM-DD`. When a pattern comes again in another draft, change its row: `Last seen` is today, and `Count` is one more. **The same draft counts one time** for each candidate: a draft that the owner changed, and sent after a later run, gives its facts two times. So keep the ids of the counted drafts in `Example`. For recipients, write the name of a person, not the address. `tidy` deletes a row 30 days after `Last seen`. An old table with a `Date` column: name that column `First seen`, and add `Last seen` with the same date.
3. **A deleted draft means "no answer wanted".** Mark it "🗑 DELETED by you" in the plan one time. The thread leaves the "needs a reply" lists. No new draft and no chase until a newer message in the thread asks the owner something. If the owner deleted it by mistake, the owner will say it.
4. **A draft that the owner changed by hand:** keep the owner's version. Never write over it.

**A new move rule.** Count the accepted moves by type: the same sender or the same kind of subject, to the same target folder. A move is accepted when the write batch did it and the next `diff` gives no `move-changed` for it. Keep the count as a candidate, with the same two dates.

After 3 accepted moves of one type with no correction, ask the owner one time: "Always move <the type in plain words> to <folder> with no question?". On a yes, add one line to the table "Move rules" of `folder-rules.md`: Type | Target folder | Yes on. At the 50-line limit, propose a merge of two rules.

**A correction of a move rule.** When `diff` gives `move-changed` for a move of a rule (the owner moved the mail back or to a different folder), remove the rule: its moves go back to level 2. Tell the owner in one line.

## 6. The three guards (path 2)

1. **One edit is not a rule.** A candidate becomes a rule after 3 occurrences, or when the owner confirms it. Before that, it stays a candidate with its counter. A row with the output `Request` is no edit: `offer.md`, section 7. **A pattern of recipients never becomes a rule by its count.** After 3 different mails, ask the owner one time: "Always put <name> in <To or Cc> for <the kind of mail>?". Only a yes makes the rule. With no yes, no draft gets a recipient because of it. After a no, keep the refusal in `decisions.md` and do not ask again.
2. **The plan shows each new rule.** The section "Learned since last run" lists each rule that passed guard 1, with its cause (the edits). The owner can refuse it: then delete the rule and keep the refusal in `decisions.md`.
3. **A rule that does not stop the same correction failed.** When the diff shows the same correction after a rule exists, report the rule as failed in "Learned since last run", with the new example. Propose a new wording or a script check.

## 7. Where a rule goes

| Kind of rule | Goes to |
|:---|:---|
| Style of the owner's mails | `memory/mail-style.md` (merge with a current pattern before you add one) |
| A ban or a taste of the owner: one person, one customer, one kind of output | `memory/feedback.md`, with "last used: <date>" |
| A fact or a setting of the owner: who the owner is, time zone, language, signature, templates, sources | `memory/profile.md` (a new fact replaces the old fact) |
| Who owns a topic | the `## Map` of the rule plugin `delegate`, or `memory/profile.md` when there is no `delegate` plugin |
| The role of a mail folder, or a move rule | `memory/folder-rules.md` (replace the old rule) |
| Rule of one source | the plugin file of that source, `## Rules` |
| General rule or defect of the package | propose a change of this repository (package text, or a script with a test when a script can check it), then delete it from `feedback.md` after the change lands |

The run proposes each move to the repository. The owner says yes. A rule that moves into the package replaces or merges an old text of the package, so that each file stays under its word limit (`memory.md`, section 5).

When a rule of `feedback.md` changes an output of the run, set its "last used" date to today.

## 8. The seed of `mail-style.md`

When `memory/mail-style.md` has no pattern, the main run seeds it one time, before the first draft. The seed is a read, so it can run in phase 1.

1. Read about 50 of the last mails that the owner wrote. Read Sent Items in the store first. When the store has fewer, read more live with `ask-marcel-office-read`: `list-mail-folder-messages --mail-folder-id sentitems --top 50 --orderby "sentDateTime desc" --exclude-meeting-responses true`.
2. Leave out the forwards with no text of the owner, the automatic replies and the meeting responses.
3. Write 8 to 12 patterns in the format of `memory.md`, section 2: greeting, sign-off, length, structure (lists or paragraphs), tone, how the owner asks, and how the owner refuses. Add the language for each type of recipient. The evidence of each pattern is "seed: sent mail, <first date> to <last date>".
4. An example holds only the words of the style: a greeting, a sign-off, a short phrase. No business content, no figure, and no name of a third person.
5. The font: read the HTML body of the sent mails (`--select body`). Find the font family and size of most of the owner's own text. Write "Font: <family> <size>pt" in `profile.md`, with no question. With no clear font, write Aptos 11pt (the default of new Outlook). Do this item also when `profile.md` has no "Font" line.
6. Tell the owner in one line: the style file from the sent mails, its path, and the font. Say when the font is the default. Ask no question.

A pattern from the owner's edits wins over a seed pattern. When an edit contradicts a seed pattern, the learn loop replaces the seed pattern (section 5). The limit of 10 KB stays.
