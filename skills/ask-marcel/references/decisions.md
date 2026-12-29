# Decisions and questions

The owner's job is to take decisions. The run finds them, prepares them with full context, and asks them before the draft that depends on them.

## 1. What is a decision

- **A decision** is a choice between real options that commits the owner or the company: yes or no to a request, money, a priority, an owner of a task, a date that the owner promises, a hire, a position to a customer, a vendor or a team, send or hold, one of two solutions.
- **Not a decision:** a fact (the team answers first, section 4), the words of a text, and the mechanics that a rule of this package already fixes.

## 2. Before you ask

1. **Search `memory/decisions.md` first (code, planned: the run checks this before each question).** Then the owner's sent mails, the owner's chat messages and the meeting transcripts. Do not ask again a decision that the owner already took.
2. **A deleted draft is a decision:** no answer wanted.
3. **A lasting decision is a rule** in `memory/feedback.md` (or a fact in `memory/profile.md`). Obey it and do not ask.

## 3. How to ask

- Ask with a choice question (`INSTRUCTIONS.md`, "Harness capabilities"), **before the draft**. One question for each decision, 2 to 4 options, the recommended option first with "(Recommended)". When the tool takes more questions in one call, put at most 4 in one call. Ask the most urgent first. Ask all of them.
- **The question gives the full context.** Assume that the owner does not know the thread. In 2 to 4 short sentences: who asks, in which thread or meeting, and the date. The background facts and numbers. A related decision that the owner took before. What is at stake, and the deadline.
- **Each option gives what will occur and its risks:** what the draft will say and who does what. The risks to the relation, money, contract or legal, the team, the dates and the owner's own commitment. What it opens or closes for later (a precedent, a second request). The recommended option says why. When an option has no real risk, say "Low risk" and why. Put long details (numbers, quoted text, a comparison) in the preview of the option, if the tool has one, or under the option.
- **An option never names** a writing standard, or a client or a person that the owner did not give in this run.
- **The run continues** on the items that do not depend on the decision. Ask as soon as the research of the item is ready.
- **Helper agents cannot ask.** A researcher writes the decision to `<run>/research/decisions-<N>.tsv`, a drafter to `<run>/writes/<group>/decisions.tsv`, and does not write that draft. The main run reads each of these files and asks.
  - The first line of the file names the columns, with a tab between them, always these: `thread`, `context`, `question`, `options`, `recommended`, `why`, `risks`, `deadline`, `draft`. When the file is there already, add only rows.
  - One row for each decision, with no tab and no line break in a cell. The options are in one cell with their numbers ("1. Yes; 2. No"), and the risks have the same numbers. `recommended` is one number, `why` its reason. `draft` is the draft that waits.
- **No answer** (the owner is away): no draft with a position. The question stays an open `decision` item (`plan-commands.md`). Ask again at the next message of the owner or at the next run.
- **Phase 1 of a morning run** (for example a scheduled session): ask nothing. Write each question to `<run>/questions.md` with the same context and options (`INSTRUCTIONS.md`, "Two phases"). Phase 2 asks them.
- **No choice-question tool** in a session with the owner: ask in plain text, one question at a time, with the same context and the options as a numbered list, and wait for each answer.

## 4. Questions that are not decisions: the team answers first

After the research, sort each open question into one of three groups. Do not give the owner the full list.

1. **A colleague can answer** (a fact, a date of a fix, a count, who does a check, a legal wording): a draft asks that person with "@Name", and the owner only sends it. Show a table: Who | Question | Draft that asks it. If no draft asks it, propose one Teams text. The usual owner of each area is in the rule plugin `delegate`, or in `memory/profile.md` when there is no `delegate` plugin.
2. **A decision:** section 3.
3. **Only the owner can answer** (a personal fact, the owner's calendar, a paper that the owner signs): ask a choice question, 2 to 4 options, recommended option first. A question that needs free text stays one plain-text question.

## 5. After the answer

1. Write one row in `memory/decisions.md` at once (date, topic, question, answer, recommended option, source thread).
2. Write or update the draft with the owner's position. The context file says "Your decision (<date>): ...". When the subject holds a date or a state, update the subject.
3. Close its `decision` item (`plan-commands.md`: `done`, by `other`, and the answer as `why`): an answered question leaves the plan. What the owner must do now, for example send the draft, is an `action` item. Add one bullet "Decision <date>: ..." to "Need to know".
4. Change at once the other drafts, Teams texts, plan rows and calendar drafts that say the same thing. Before the edits, list the Drafts folder and Sent Items again: the owner sends and deletes drafts during the run.
5. An answer can be a third option ("already signed"). Follow what the owner wrote, not the option list.
6. When the answer is not the recommended option, the learn loop records the difference (`learn-loop.md`).
