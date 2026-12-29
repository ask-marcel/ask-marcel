import { describe, expect, it } from 'bun:test';
import { readFileSync } from 'node:fs';
import path from 'node:path';

// Texts that the plays with the zips of 1.1.0 showed to be wrong or hard to read.
const SKILL = path.join(import.meta.dir, '..', '..', '..', 'skills', 'ask-marcel');
const textOf = (file: string): string => readFileSync(path.join(SKILL, file), 'utf8').replaceAll('\r\n', '\n');
const lineOf = (file: string, start: string): string =>
  textOf(file)
    .split('\n')
    .find((line) => line.startsWith(start)) ?? '';

describe('the words that a play showed to be wrong', () => {
  it('"Remove Ask Marcel" asks as step 1, before the background update is switched off', () => {
    expect(lineOf('references/background.md', '1. **Ask first.**')).toContain('ask for one yes. Until then, only read');
    expect(lineOf('references/background.md', '2. The work folders')).toContain('`background off --workspace <folder>`');
    expect(textOf('references/background.md')).toContain('`<ask-marcel>` is the program of this skill: `one-question.md`, section 3, item 1');
    expect(lineOf('references/background.md', '6. Delete the skill folder')).toContain('the folder of step 2 with the programs');
  });

  it('no text promises a browser window that the computer cannot open', () => {
    for (const file of ['references/background.md', 'references/one-question.md']) {
      expect([file, textOf(file).includes('window opens now')]).toEqual([file, false]);
      expect([file, textOf(file).includes('A browser window should open now.')]).toEqual([file, true]);
    }
  });

  it('the divider of a reply is the one of the tool, and an answered question leaves the plan', () => {
    expect(textOf('references/drafts.md')).toContain('Keep it as it is, and add none.');
    expect(textOf('references/drafts.md')).not.toContain('<hr align');
    expect(lineOf('references/decisions.md', '3. Close its `decision` item')).toContain('an answered question leaves the plan');
  });

  it('`paths` is a command of Ask Marcel, and runs again when the zone is the one of the computer', () => {
    expect(lineOf('references/one-question.md', '2. Run `<ask-marcel> paths`.')).toContain('Each other command here');
    expect(lineOf('references/question-routes.md', '- **Your own "today"**')).toContain('When its `zoneSource` is `computer`, run `paths --tz <zone>`');
  });

  it('an answer to something else is no yes to the batch, and a decision that the owner put off is not asked again', () => {
    expect(lineOf('references/writes.md', '3. **One yes for the batch.**')).toContain('or an answer to something else never does');
    expect(textOf('INSTRUCTIONS.md')).toContain('except one put off in this run');
  });

  it('the entry of the skill names the page for a plugin that goes off', () => {
    expect(textOf('SKILL.md')).toContain('- Switch off a plugin: `references/offer.md`.');
    expect(textOf('references/offer.md')).toContain('| "Switch it off" |');
  });
});

describe('a block of the plan that is a calendar draft already', () => {
  it('names the draft by its id, and only when that is sure', () => {
    const rule = lineOf('references/plan.md', '- **Each meeting gets a prep row before it');

    expect(rule).toContain('take the `start`, `end` and `event_id` of that event');
    expect(rule).toContain('Not sure that it is the same block? Give no `eventId`.');
    expect(lineOf('references/plan-commands.md', '| `rows` |')).toContain('`eventId`: `plan.md`, section 1.');
  });
});

describe('a close with no plan', () => {
  it('needs the word of the owner, and is never used when nobody is there', () => {
    const receipt = textOf('references/receipt.md');

    expect(receipt).toContain('the owner must say in this conversation that he wants no plan');
    expect(receipt).toContain('With nobody there (phase 1, a scheduled task), never use it');
    expect(receipt).toContain('| "this run read changes and made no plan ..." |');
  });
});
