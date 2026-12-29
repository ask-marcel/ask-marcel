import { describe, expect, it } from 'bun:test';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import type { DraftShot } from '../src/domain/snapshot-input.ts';
import { draftOf } from '../src/domain/snapshot-input.ts';
import { textFact } from '../src/domain/learn-diff.ts';
import type { IndexedMessage } from '../src/domain/message-index.ts';

// What the brief of the drafter says about `text` in the drafts file, against the code that compares it on the next day.
const SKILL = path.join(import.meta.dir, '..', '..', '..', 'skills', 'ask-marcel');
const textOf = (...file: ReadonlyArray<string>): string => readFileSync(path.join(SKILL, ...file), 'utf8').replaceAll('\r\n', '\n');
const brief = textOf('agents', 'drafter.md').split('\n## Drafts file\n', 2)[1] ?? '';
const example = draftOf((JSON.parse(brief.split('```json\n', 2)[1]?.split('\n```', 1)[0] ?? '[]') as ReadonlyArray<unknown>)[0]);

const SIGNATURE = 'Robin Example';
// The same draft in the store, with the empty lines and the signature that the mail has.
const STORED = `Hello Ann,\n\nThe offer is ready.\n\nThanks\n\n${SIGNATURE}\nHead of Sales`;
const unsent: IndexedMessage = {
  key: '<abc@example.com>',
  utc: '2026-11-30T09:15:00Z',
  direction: 'draft',
  from: 'Robin Example',
  subject: 'Offer of March',
  folder: 'Drafts',
  flag: '',
  categories: [],
  importance: 'normal',
  note: 'Mailbox/threads/t/t1.md',
  to: ['ann@example.com'],
  position: '1/1',
};
const factFor = (text: string): ReturnType<typeof textFact> => textFact({ ...(example as DraftShot), text }, { kind: 'unsent', message: unsent }, STORED, SIGNATURE);

describe('the text of a draft in the drafts file', () => {
  it('counts as untouched when it has the form of the example', () => {
    expect(factFor(example?.text ?? '')).toBeUndefined();
  });

  it('counts as changed by the owner with no greeting and no sign-off, or with all in one line', () => {
    expect(factFor('The offer is ready.')).toMatchObject({ kind: 'draft-changed', removed: [], added: ['Hello Ann,', 'Thanks'] });
    expect(factFor('Hello Ann, The offer is ready. Thanks')).toMatchObject({ kind: 'draft-changed' });
  });

  it('is the whole text with greeting and sign-off, in the brief and in the page of the learn loop', () => {
    expect(brief).toContain(
      '`text` is the whole text of the draft, word for word: the greeting, each paragraph on its own line, and the sign-off. No signature and no quoted mail.'
    );
    expect(textOf('references', 'learn-loop.md')).toContain(
      '`text`: the whole text, with greeting and sign-off, each paragraph on its own line, with no signature and no quoted mail.'
    );
  });
});
