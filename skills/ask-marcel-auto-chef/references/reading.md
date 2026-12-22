# The reading account

Each new item of a run gets a reader before the triage. The program cuts the exact new text of each item from the store, puts the items in reading packs, and checks the receipt of the readers. Only a skip rule of the owner keeps an item from a reader. Each item that is not read goes to the next run, and the plan shows the count.

## 1. The steps

Do these steps in step 3 of the run, after `changes`:

1. Run `reading --collect <collect-file>`. It writes `<run>/reading/` and prints `items`, `toRead`, `skipped`, `resaves`, `carried`, `overCap`, `lostPruned` and `packs` (the pack files).
2. Start one reader for each pack (`agents/reader.md`, fast model), at most 6 at the same time. Give each one the path of its pack and the memory files of its brief.
3. When all readers stopped, run `reading-check --collect <collect-file>`. It prints `read`, `notRead`, `attachmentsToRead`, `retryPacks` and `verdictsFile`.
4. If `retryPacks` is not empty, start one new reader for each retry pack. Then run `reading-check` again. The program makes retry packs one time only.
5. Give the triage `verdictsFile` (`<run>/reading/verdicts.md`).

`reading` stops when `memory/reading-rules.md` is wrong. Run `check`: `invalidReadingRules` gives each wrong line and its cause. Correct the file with the owner, then run `reading` again.

## 2. The items

| Kind | What the reader gets |
|:---|:---|
| `mail` | The own text of the new mail: its section of the thread note, with no quoted part. The attachments: name and size. |
| `chat` | The new messages of the chat day note (by `message_id`), and each edited message, marked. |
| `channel`, `group-mail` | The new sections of the note. |
| `document` | The changed lines, with 3 lines before and after each group and the heading of their section. A new document: the full text. |
| `calendar`, `task`, `plugin`, `other` | The whole text. |

A document whose text did not change (only the front matter, a new `last_modified`) is a re-save: the program counts it, and no reader gets it. When the version before is pruned, the program compares the hash of the body at the last close: the same hash is a re-save, another hash gives the full text, marked "The version before is not kept".

An item larger than a pack (6,000 words) is cut into parts at the end of a paragraph, each part in its own pack. It is read only when each part has a valid line.

A forward with no own text: its news is only in the quoted part, which the store does not keep. Its item says "No own text", and the reader gives `check`. The triage then reads the mail body.

## 3. The packs and the cap

A pack holds at most 6,000 words and 25 items. The order: the carried items first, then mail, chat, channel, group mail, task, calendar, plugin, document and other. In each kind, the oldest source first, with the items of one source together.

One run reads at most 40 packs (about 25 minutes). The items after the cap are "over the cap": the next run reads them first. The plan shows their count.

## 4. The receipt

The program counts an item as read only when each of its parts has a line with `read: true`, a verdict, and a quote of 3 to 15 words that it finds in the text of that part (case, spaces and marks do not count). Each other item is "not read", with its cause, in the account and in `verdicts.md`.

An item that is not read after the retry goes to `state/reading-unread.jsonl` at `done`. The next run reads it first, marked "carried from <run>". An item that 3 runs did not read goes to "Need to know", with its kind and source. A carried item whose source a prune deleted is "lost: pruned": the plan shows it one time.

## 5. Attachments

The reader gets the name and the size of each attachment of a mail. It writes `"attachments": "read-needed"` when the mail asks for a review, an approval or a signature, or when it refers to the file for the facts. `verdicts.md` marks these items "attachment: read needed": the triage makes them research items, and a document reader (`agents/document-reader.md`) reads the file in full.

An attachment of a vague mail with no such ask stays unread. The plan says how many: "Attachments: N listed and not read".

## 6. The skip rules of the owner

`memory/reading-rules.md` holds one table:

| Kind | Match | Value | Why |
|:---|:---|:---|:---|
| mail | from | `noreply@example.com` | notifications of the ticket tool |

| Kind | Matches |
|:---|:---|
| `mail` | `from` (the address), `from domain`, `subject starts`, `folder` |
| `chat` | `chat` (the name), `path starts` |
| `document` | `path starts`, `file type` (`.csv`) |
| `plugin` | `plugin` (the name) |
| other kinds | `path starts` |

A match is exact or "starts with", with no care for case: never a pattern. A rule needs a Why. A rule cannot skip a whole kind (`path starts /`, a type with no dot, a domain with no dot). At most 50 rules.

With no rule, a reader reads each newsletter and notification (they are short) and gives `fyi`. When the triage sees the same sender give only `fyi` items, it proposes a skip rule in `triage.md`. Ask the owner. Write the rule only after the owner's yes, with the owner's reason as the Why.

The plan counts the items of each rule. A rule that skipped nothing in 30 days is a warning in the plan. The rule stays until the owner removes it.

## 7. Runs of different types

- The first run (baseline): `reading` makes no packs. It keeps the hash of each document, event, task and other note, and the first `done` writes the hash snapshot.
- Phase 2 more than 4 hours after phase 1: after the new `changes`, run `reading --collect <collect-file> --after <phase 1 run folder>`. It makes packs only for what changed after phase 1, and again for each item of phase 1 that is not read.
- A store sync that added a source: its notes are not news (`extensionBaseline`), so they are not items.
- After a prune: a deleted note is not an item.

## 8. The plan

`plan` reads the account of the run. The header has one line: "Reading: N items. Read … · Skipped by your rules … · Re-saves … · Not read … (carried to the next run)". The section "Reading account" has one row for each kind, the attachments line, the count of each skip rule, and the warnings. With a mail item, it also says that the quoted parts are not read: the store does not keep them. "Need to know" names each item that 3 runs did not read, and each item lost to a prune.
