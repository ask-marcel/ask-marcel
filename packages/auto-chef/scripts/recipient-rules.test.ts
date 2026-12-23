import { describe, expect, it } from 'bun:test';
import { readFileSync } from 'node:fs';
import path from 'node:path';

// The owner was told that no draft gets a recipient by itself. Only the skill text holds these rules.
const SKILL = path.join(import.meta.dir, '..', '..', '..', 'skills', 'ask-marcel-auto-chef');
const textOf = (...file: ReadonlyArray<string>): string => readFileSync(path.join(SKILL, ...file), 'utf8').replaceAll('\r\n', '\n');
const lineOf = (text: string, start: string): string => text.split('\n').find((line) => line.trimStart().startsWith(start)) ?? '';
const loop = textOf('references', 'learn-loop.md');
const drafter = textOf('agents', 'drafter.md');

describe('a pattern in the recipients that the owner changes', () => {
  it('becomes a rule only by the yes of the owner, never by its count', () => {
    const guard = lineOf(loop, '1. **One edit is not a rule.**');

    expect(guard).toContain('**A pattern of recipients never becomes a rule by its count.** After 3 different mails, ask the owner one time');
    expect(guard).toContain('Only a yes makes the rule. With no yes, no draft gets a recipient because of it.');
    expect(lineOf(loop, '- `draft-recipients`:')).toContain('is never a rule by its count');
  });

  it('counts each draft one time, and not the facts of the first run after the update', () => {
    expect(lineOf(loop, '2. Candidates live in')).toContain('**The same draft counts one time** for each candidate');
    expect(lineOf(loop, 'The first `diff` after an update')).toContain('an `added` person of that run is no pattern');
  });
});

describe('the recipients in the drafts file', () => {
  it('are all the addresses that the draft has after the last write, so that a reply to all gives no false fact', () => {
    expect(lineOf(drafter, '4. **Read it back**')).toContain('--select id,internetMessageId,webLink,body,toRecipients,ccRecipients`');
    expect(lineOf(drafter, '5. After the last write')).toContain('`to` and `cc` hold all the addresses of that read');
    expect(lineOf(loop, '- `drafts`: the objects of each drafts file')).toContain('`to` and `cc` (all the addresses, from a read after the last write)');
  });
});
