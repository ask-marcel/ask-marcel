import { describe, expect, it } from 'bun:test';
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';

// Rules of the owner that only the skill text holds. A later change of the text must not lose one of them unseen.
const SKILL = path.join(import.meta.dir, '..', '..', '..', 'skills', 'ask-marcel-auto-chef');
const textOf = (...file: ReadonlyArray<string>): string => readFileSync(path.join(SKILL, ...file), 'utf8').replaceAll('\r\n', '\n');
const lineOf = (text: string, start: string): string => text.split('\n').find((line) => line.trimStart().startsWith(start)) ?? '';
const main = textOf('INSTRUCTIONS.md');
const drafter = textOf('agents', 'drafter.md');
const writes = textOf('references', 'writes.md');
const plugins = textOf('references', 'plugins.md');
const allLines = ['.', 'agents', 'references']
  .flatMap((folder) => readdirSync(path.join(SKILL, folder)).map((name) => path.join(folder, name)))
  .filter((name) => name.endsWith('.md'))
  .flatMap((name) => textOf(name).split('\n'));

describe('the calendar drafts', () => {
  it('have no names of attendees in the body', () => {
    expect(lineOf(writes, '| Calendar draft |')).toContain('No names of attendees in the body: they go in the plan row.');
    expect(lineOf(drafter, '- **Calendar drafts:**')).toContain('no attendees, and no names of attendees in the body');
  });

  it('never use the option planned-attendees, and no text tells an agent to', () => {
    const mentions = allLines.filter((line) => line.includes('planned-attendees') || /planned attendees/i.test(line));

    expect(mentions).toHaveLength(1);
    expect(mentions[0]).toContain('Never use the option `planned-attendees`.');
  });

  it('of a private event say only "Preparation", with no body and no file, also when the meeting is not found', () => {
    const rule = lineOf(drafter, '- **Calendar drafts:**');

    expect(rule).toContain('When its `sensitivity` is `private`, `personal` or `confidential`');
    expect(rule).toContain('is only "[DRAFT] Preparation", with no body and no file');
    expect(rule).toContain('When you cannot find the meeting, do the same.');
    expect(lineOf(writes, '| Attachment on a draft |')).toContain('never on a block of a private event');
  });
});

describe('a draft that is not in the store', () => {
  it('is not a deleted draft: it does not mean "no answer wanted"', () => {
    expect(main).toContain('A deleted draft means "no answer wanted", a missing one does not');
    expect(lineOf(textOf('references', 'learn-loop.md'), '- `draft-missing`:')).toContain('so it does not mean "no answer wanted"');
  });
});

// A sign-in that ended gives no news, so a run that stops there would tell nobody. The condition works in both
// directions: the plan gets the request one time, not in each hourly run, and loses it after the sign-in.
describe('a run with nothing new', () => {
  it('stops only when the plan asks for a sign-in exactly when the owner is needed', () => {
    const stop = lineOf(main, '3. Stop only when `nothingNew` is true');

    expect(stop).toContain('the plan asks for a sign-in exactly when `signIn` is `needs-owner`');
    expect(lineOf(main, '3. When `signIn` of `<collect-file>` is `needs-owner`')).toContain('"Ask Marcel needs you to sign in" is the first line of the plan');
  });
});

describe('a plugin', () => {
  it('is on only after the yes of the owner, one for each plugin', () => {
    expect(plugins).toContain("It is on after the owner's yes.");
    expect(lineOf(plugins, "**The owner's yes.**")).toContain('No step reads or starts a plugin that waits');
    expect(lineOf(plugins, "**The owner's yes.**")).toContain('Only after his yes, run `<auto-chef> plugins approve <name>');
    expect(lineOf(main, '- `waitingPlugins`:')).toContain('ask one yes for each');
  });
});

// The pinned office tool makes a reply draft first. For a thread in plain text it then refuses the HTML, and the empty
// draft stays in the mailbox: a second create command makes a second draft.
describe('an error of a command that creates a mail draft', () => {
  const rule = lineOf(drafter, '**After an error of a create command');
  const update = lineOf(drafter, '- A draft is there:');
  const blocked = lineOf(drafter, '- It fails again:');

  it('makes no second draft: the drafter updates the one that is there', () => {
    expect(rule).toContain('never run it again at once.** The draft can be there already');
    expect(rule).toContain('Take the draft id from the error.');
    expect(update).toContain('A reply or a forward: with `update-mail-draft --comment`, and for a forward give `--cc-recipients` and `--subject` again.');
    expect(update).toContain('A new mail: with `--body-file`.');
  });

  it('never takes an older draft of the owner for the new one', () => {
    expect(rule).toContain('Only a draft that was not there in step 1 counts, of the same kind (reply, forward, new mail) and with the same recipients');
  });

  it('with no draft there, tries one more time after the cause is corrected', () => {
    expect(lineOf(drafter, '- No draft is there:')).toContain('correct the cause and run the command one more time');
  });

  it('for a thread in plain text gives plain text, with no check of the layout', () => {
    expect(update).toContain('For a Text body, use `--body-content-type Text`');
    expect(update).toContain('in step 4 and in `drafts.md` do not apply to it');
  });

  it('keeps an empty draft out of the drafts file, which the learn loop compares, and tells the owner', () => {
    expect(blocked).toContain('report the item under "Blocked", with the text and the id of a draft that stays');
    expect(blocked).toContain('Never write an empty draft into the drafts file');
  });
});
