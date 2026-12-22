import { describe, expect, it } from 'bun:test';
import { bodyOf, chatMessagesOf, frontField, newChatMessages, sectionsOf, sectionsSince } from './note-text.ts';

const chatNote = (messages: ReadonlyArray<readonly [string, string, string]>): string =>
  [
    '---',
    'source: teams-chat',
    'chat: Project team',
    'day: 2026-12-18',
    '---',
    '',
    ...messages.flatMap(([time, id, text]) => [`### ${time} · Person ${id}`, '', `message_id \`${id}\``, '', text, '']),
  ].join('\n');

describe('the body of a note', () => {
  it('is the text after the front matter, also with Windows line ends', () => {
    expect(bodyOf('---\nsource: x\n---\n\n# Title\n\nText\n')).toBe('# Title\n\nText');
    expect(bodyOf('---\r\nsource: x\r\n---\r\nText\r\n')).toBe('Text');
  });

  it('is the whole text of a note with no front matter, or with a front matter that never closes', () => {
    expect(bodyOf('# Title\n\nText')).toBe('# Title\n\nText');
    expect(bodyOf('---\nsource: x\nText')).toBe('---\nsource: x\nText');
  });

  it('keeps a line of three dashes in a note with no front matter, and an empty front matter gives the text after it', () => {
    expect(bodyOf('# Title\n---\nText')).toBe('# Title\n---\nText');
    expect(bodyOf('---\n---\nText')).toBe('Text');
  });

  it('gives no field from a note with no front matter, and reads a front matter with Windows line ends', () => {
    expect(frontField('# Title\ntimezone: Europe/Paris\n---\nText', 'timezone')).toBe('');
    expect(frontField('---\r\ntimezone: Europe/Paris\r\n---\r\nText', 'timezone')).toBe('Europe/Paris');
  });

  it('gives one field of the front matter, and nothing from the body', () => {
    const note = '---\ntimezone: Europe/Paris\nsource: x\n---\ntimezone: not this\n';

    expect([frontField(note, 'timezone'), frontField(note, 'source'), frontField(note, 'missing'), frontField('timezone: x', 'timezone')]).toEqual(['Europe/Paris', 'x', '', '']);
  });
});

describe('the sections of a note', () => {
  it('start at each heading of the level, and the title before them is not a section', () => {
    expect(sectionsOf('# Title\n\nintro\n\n## A\n\none\n\n### not a section\n\n## B\ntwo', '## ')).toEqual([
      { heading: '## A', text: '## A\n\none\n\n### not a section' },
      { heading: '## B', text: '## B\ntwo' },
    ]);
  });

  it('keep the sections at or after a local time, and each section with no time', () => {
    const body = '# Offer\n\n## 2026-12-17 16:00 — Old\n\nold\n\n## 2026-12-18 08:10 — At\n\nat\n\n## 2026-12-18 09:00 — New\n\nnew\n\n## Undated\n\nkept';

    expect(sectionsSince(body, '## ', '2026-12-18 08:10').map((section) => section.heading)).toEqual(['## 2026-12-18 08:10 — At', '## 2026-12-18 09:00 — New', '## Undated']);
  });

  it('take the time only at the start of a heading, so a time later in the heading does not date the section', () => {
    expect(sectionsSince('## Notes ## 2026-12-17 16:00\n\nkept', '## ', '2026-12-18 08:10').map((section) => section.heading)).toEqual(['## Notes ## 2026-12-17 16:00']);
  });
});

describe('the new messages of a chat day note', () => {
  it('reads each message with its id', () => {
    expect(chatMessagesOf(chatNote([['08:00', 'm1', 'Hello']]))).toEqual([{ id: 'm1', text: '### 08:00 · Person m1\n\nmessage_id `m1`\n\nHello' }]);
  });

  it('gives an empty id to a message with no message_id line, also when its text names one inside a line', () => {
    expect(chatMessagesOf('### 08:00 · Person\n\nHe wrote message_id `abc` here')).toEqual([{ id: '', text: '### 08:00 · Person\n\nHe wrote message_id `abc` here' }]);
  });

  it('are the messages whose id the version at the cursor does not have, whatever their time', () => {
    const before = chatNote([
      ['08:00', 'm1', 'Hello'],
      ['09:00', 'm2', 'Second'],
    ]);
    const now = chatNote([
      ['07:59', 'm0', 'Late in the list, early in time'],
      ['08:00', 'm1', 'Hello'],
      ['09:00', 'm2', 'Second'],
      ['10:00', 'm3', 'Third'],
    ]);

    expect(newChatMessages(before, now).map((message) => [message.id, message.edited])).toEqual([
      ['m0', false],
      ['m3', false],
    ]);
  });

  it('give an old message with new text as edited', () => {
    const before = chatNote([['08:00', 'm1', 'Hello']]);
    const now = chatNote([['08:00', 'm1', 'Hello, the price is 12']]);

    expect(newChatMessages(before, now)).toEqual([{ id: 'm1', text: '### 08:00 · Person m1\n\nmessage_id `m1`\n\nHello, the price is 12', edited: true }]);
  });

  it('are all the messages of a note with no version at the cursor', () => {
    const now = chatNote(Array.from({ length: 40 }, (_, index) => [`08:${String(index).padStart(2, '0')}`, `m${index}`, `Message ${index}`] as const));

    expect(newChatMessages(undefined, now)).toHaveLength(40);
  });
});
