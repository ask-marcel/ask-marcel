import { describe, expect, it } from 'bun:test';
import { hashOf } from './plugin-receipt.ts';
import type { Cut, CutInput } from './reading-cut.ts';
import { bodyHash, CHANGED_LINES, cutNote, NEW_DOCUMENT, NOT_KEPT } from './reading-cut.ts';

const CURSOR = '2026-12-18T07:10:00.000Z';

const input = (more: Partial<CutInput>): CutInput => ({ kind: 'other', now: '', before: undefined, storedHash: undefined, cursor: CURSOR, ...more });
const cutOf = (more: Partial<CutInput>): Cut => cutNote(input(more));
const thread = (sections: ReadonlyArray<string>): string => ['---', 'timezone: Europe/Paris', '---', '', '# Offer', '', ...sections].join('\n');

const chat = (ids: ReadonlyArray<readonly [string, string]>): string =>
  ['---', 'chat: Team', '---', '', ...ids.flatMap(([id, text]) => ['### 08:00 · Person', '', `message_id \`${id}\``, '', text, ''])].join('\n');

const doc = (lines: ReadonlyArray<string>, modified = '2026-12-18'): string => ['---', `last_modified: ${modified}`, 'synced_at: now', '---', '', ...lines].join('\n');

describe('the cut of a chat day note', () => {
  it('gives the new messages, and names the edited ones', () => {
    const before = chat([
      ['m1', 'Hello'],
      ['m2', 'Price is 10'],
    ]);
    const now = chat([
      ['m1', 'Hello'],
      ['m2', 'Price is 12'],
      ['m3', 'Can you sign?'],
    ]);
    const cut = cutOf({ kind: 'chat', before, now });

    expect(cut.resave ? [] : [cut.text.includes('Price is 12'), cut.text.includes('Can you sign?'), cut.text.includes('Hello'), cut.marks]).toEqual([
      true,
      true,
      false,
      ['Edited messages (new text, same id): m2'],
    ]);
  });

  it('is a re-save when no message is new or edited (a removed message)', () => {
    expect(
      cutOf({
        kind: 'chat',
        before: chat([
          ['m1', 'a'],
          ['m2', 'b'],
        ]),
        now: chat([['m1', 'a']]),
      })
    ).toEqual({ resave: true });
  });

  it('gives each message of a note with no version at the cursor, with no mark', () => {
    const cut = cutOf({ kind: 'chat', now: chat([['m1', 'a']]) });

    expect(cut).toEqual({ resave: false, text: '### 08:00 · Person\n\nmessage_id `m1`\n\na', marks: [] });
  });
});

describe('the cut of a group inbox thread or a channel post', () => {
  it('gives the sections that the version at the cursor did not have', () => {
    const before = thread(['## 2026-12-17 16:00 — A\n\none']);
    const now = thread(['## 2026-12-17 16:00 — A\n\none', '## 2026-12-18 09:00 — B\n\ntwo']);

    expect(cutOf({ kind: 'group-mail', before, now })).toEqual({ resave: false, text: '## 2026-12-18 09:00 — B\n\ntwo', marks: [] });
  });

  it('with no version at the cursor, gives the sections at or after the cursor in the zone of the note', () => {
    const now = thread(['### 2026-12-18 08:09 · A\n\nbefore', '### 2026-12-18 08:10 · B\n\nat the cursor']);

    expect(cutOf({ kind: 'channel', now })).toEqual({ resave: false, text: '### 2026-12-18 08:10 · B\n\nat the cursor', marks: [] });
  });

  it('uses UTC for a note with no zone, and is a re-save with no new section', () => {
    const now = '# Post\n\n### 2026-12-18 07:00 · A\n\nold';

    expect(cutOf({ kind: 'channel', now })).toEqual({ resave: true });
  });
});

describe('the cut of a document', () => {
  it('is a re-save when only the front matter changed', () => {
    expect(cutOf({ kind: 'document', before: doc(['# Offer', 'Price 12'], '2026-12-17'), now: doc(['# Offer', 'Price 12']) })).toEqual({ resave: true });
  });

  it('gives only the changed lines against the version at the cursor', () => {
    const cut = cutOf({ kind: 'document', before: doc(['# Offer', 'Price 12']), now: doc(['# Offer', 'Price 14']) });

    expect(cut).toEqual({ resave: false, text: '@@ # Offer\n  # Offer\n+ Price 14\n- Price 12', marks: [CHANGED_LINES] });
  });

  it('gives the full text of a new document', () => {
    expect(cutOf({ kind: 'document', now: doc(['# Offer', 'Price 12']) })).toEqual({ resave: false, text: '# Offer\nPrice 12', marks: [NEW_DOCUMENT] });
  });

  it('with no archived version, compares with the hash of the last close', () => {
    const now = doc(['# Offer', 'Price 12']);

    expect([cutOf({ kind: 'document', now, storedHash: bodyHash(now) }), cutOf({ kind: 'document', now, storedHash: hashOf('other') })]).toEqual([
      { resave: true },
      { resave: false, text: '# Offer\nPrice 12', marks: [NOT_KEPT] },
    ]);
  });
});

describe('the cut of a calendar event, a task or another note', () => {
  it('gives the whole note, or a re-save when its body is the same as the version at the cursor or the hash of the last close', () => {
    const now = '---\nstart: 2026-12-19T09:00\n---\n\n# Weekly\n\nRoom 2';

    expect([
      cutOf({ kind: 'calendar', now }),
      cutOf({ kind: 'task', now, before: '---\nstart: x\n---\n\n# Weekly\n\nRoom 2' }),
      cutOf({ kind: 'other', now, storedHash: bodyHash(now) }),
    ]).toEqual([{ resave: false, text: now, marks: [] }, { resave: true }, { resave: true }]);
  });
});
