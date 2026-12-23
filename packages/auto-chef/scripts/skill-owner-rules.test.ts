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

describe('a plugin', () => {
  it('is on only after the yes of the owner, one for each plugin', () => {
    expect(plugins).toContain("It is on after the owner's yes.");
    expect(lineOf(plugins, "**The owner's yes.**")).toContain('No step reads or starts a plugin that waits');
    expect(lineOf(plugins, "**The owner's yes.**")).toContain('Only after his yes, run `<auto-chef> plugins approve <name>');
    expect(lineOf(main, '- `waitingPlugins`:')).toContain('ask one yes for each');
  });
});
