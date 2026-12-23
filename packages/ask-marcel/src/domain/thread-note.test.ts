import { describe, expect, it } from 'bun:test';
import { ownTextOf } from './thread-note.ts';

const HEADING = '## 2026-12-01 02:00 — Sam Lee to Alex Owner';
const IDS = 'message_id `AAMk-1` · internet_message_id `<m1@mail.example.com>`';
const DATA = 'from s.lee@example.com · to owner@example.com · folder Inbox';
const noteOf = (...blocks: ReadonlyArray<string>): string => `${['# Launch', ...blocks].join('\n\n')}\n`;

describe('the own text of one message of a thread note', () => {
  it('has no data line, whatever part that line starts with', () => {
    const lines = [
      'to s.lee@example.com · folder Drafts',
      'cc b.ray@example.com',
      'folder Drafts · not sent',
      'not sent · flag open',
      'unread',
      'flag open',
      'importance high',
      'categories Work',
    ];

    expect(lines.map((line) => ownTextOf(noteOf(HEADING, line, IDS, 'Hello.'), 1))).toEqual(lines.map(() => 'Hello.'));
    expect(ownTextOf(noteOf(HEADING, 'folder Drafts · not sent', 'Hello.'), 1)).toBe('Hello.');
    expect(ownTextOf(noteOf(HEADING, 'from s.lee@example.com', 'Hello.'), 1)).toBe('Hello.');
    expect(ownTextOf(`${HEADING}\n  \n${DATA}\n  \n${IDS}\nHello.`, 1)).toBe('Hello.');
  });

  it('keeps a first line that only looks like a data line', () => {
    expect(ownTextOf(noteOf(HEADING, IDS, 'to be clear · I agree.'), 1)).toBe('to be clear · I agree.');
    expect(ownTextOf(noteOf(HEADING, 'to be clear, I agree.'), 1)).toBe('to be clear, I agree.');
    expect(ownTextOf(noteOf(HEADING, 'from here on, it works.'), 1)).toBe('from here on, it works.');
    expect(ownTextOf(noteOf(HEADING, 'back to the plan · 10:00', 'Hello.'), 1)).toBe('back to the plan · 10:00\n\nHello.');
    expect(ownTextOf(noteOf(HEADING, 'back to the plan', IDS), 1)).toBe(`back to the plan\n\n${IDS}`);
    expect(ownTextOf(noteOf(HEADING, 'Monday · 10:00', 'Hello.'), 1)).toBe('Monday · 10:00\n\nHello.');
    expect(ownTextOf(noteOf(HEADING, DATA, IDS, 'folders are full.'), 1)).toBe('folders are full.');
  });

  it('keeps a line of ids that the sender wrote below the first words', () => {
    expect(ownTextOf(noteOf(HEADING, DATA, 'See this:', IDS), 1)).toBe(`See this:\n\n${IDS}`);
    expect(ownTextOf(noteOf(HEADING, 'See this:', IDS), 1)).toBe(`See this:\n\n${IDS}`);
    expect(ownTextOf(noteOf(HEADING, DATA, `The ${IDS}`), 1)).toBe(`The ${IDS}`);
  });

  it('starts no message at a heading with no time, or at a line that only holds a heading', () => {
    const text = ['## 2026-12-08 — Plan', '### 2026-12-08 10:00 — Plan', 'See ## 2026-12-08 10:00 — Plan'];

    expect(ownTextOf(noteOf(HEADING, ...text), 1)).toBe(text.join('\n\n'));
    expect(ownTextOf(noteOf(HEADING, ...text), 2)).toBeUndefined();
  });

  it('starts no message at a heading with a time that the sender wrote, when the messages of the note have a data line', () => {
    const text = noteOf(HEADING, DATA, 'Hello.', '## 2026-12-08 10:00 — Kick-off', 'from Monday on, all teams join.', HEADING, DATA, 'I agree.');

    expect(ownTextOf(text, 1)).toBe('Hello.\n\n## 2026-12-08 10:00 — Kick-off\n\nfrom Monday on, all teams join.');
    expect(ownTextOf(text, 2)).toBe('I agree.');
    expect(ownTextOf(text, 3)).toBeUndefined();
  });

  it('is empty when nothing stands below the heading, and absent when the note has no message', () => {
    expect(ownTextOf(noteOf(HEADING), 1)).toBe('');
    expect(ownTextOf(noteOf(HEADING, DATA, IDS), 1)).toBe('');
    expect(ownTextOf(noteOf('Hello.'), 1)).toBeUndefined();
  });

  it('ends at the marker of the quoted part, and not at a line that names it or has more words', () => {
    const marker = '<!-- ask-marcel-office-sync:quoted-part -->';

    expect(ownTextOf(noteOf(HEADING, DATA, IDS, 'I agree.', ` ${marker} `, 'Old.'), 1)).toBe('I agree.');
    expect(ownTextOf(noteOf(HEADING, DATA, IDS, `The ${marker}`, `${marker} here`), 1)).toBe(`The ${marker}\n\n${marker} here`);
  });
});
