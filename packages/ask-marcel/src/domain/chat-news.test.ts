import { describe, expect, it } from 'bun:test';
import { canMissRows, chatRowsIn, isChatNote, messagesToRead } from './chat-news.ts';

const PATH = 'Chats/Garden/2026-12-01.md';
const ALL = 'all, the store does not say which are new';
type Row = Readonly<Record<string, unknown>>;

const lineOf = (row: Row): string => JSON.stringify({ path: PATH, ...row });
const blockOf = (id: string, time: string, text = 'Text'): string => `### ${time} · Sam Lee\n\nmessage_id \`${id}\`\n\n${text}\n`;
const NOTE = ['# Garden, 2026-12-01', '', blockOf('m1', '08:00'), blockOf('m5', '08:05'), blockOf('m30', '08:30')].join('\n');

const wordsOf = (rows: ReadonlyArray<Row>, note = NOTE): string => {
  const found = chatRowsIn([rows.map((row) => lineOf(row)).join('\n')]);
  return found === undefined ? 'damaged' : messagesToRead(note, PATH, found).messages;
};

describe('a chat note', () => {
  it.each([
    [PATH, true],
    ['Chats/Garden/2026-12-01/_linked/Budget.docx.md', false],
    ['Chats/Garden/2026-12-01.media/2026-12-01.md', false],
    ['Chats/Garden/_index.md', false],
    ['Chats/Garden/2026-12-01.md.bak', false],
    ['Picked/Chats/Garden/2026-12-01.md', false],
    ['Teams/Garden/2026-12-01.md', false],
  ])('is %s: %p', (path, is) => {
    expect(isChatNote(path)).toBe(is);
  });
});

describe('the messages to read', () => {
  it.each([
    ['an older message was edited', [{ new_message_ids: ['m30'], edited_message_ids: ['m1'] }], 'from 08:30 on, first message_id `m30`, and the edited message_id `m1`'],
    [
      'the edit has a row of its own',
      [{ new_message_ids: ['m30'] }, { edited_message_ids: ['m5', 'm1'] }],
      'from 08:30 on, first message_id `m30`, and the edited message_id `m1`, `m5`',
    ],
    ['the edited one comes after the first new one', [{ new_message_ids: ['m5'], edited_message_ids: ['m30'] }], 'from 08:05 on, first message_id `m5`'],
    ['two were only edited', [{ edited_message_ids: ['m1', 'm30'] }], 'none is new, only the edited message_id `m1`, `m30`'],
    ['the edited one went later', [{ edited_message_ids: ['m0'] }], 'none is new, one went'],
    ['the new one went later', [{ new_message_ids: ['m9'], edited_message_ids: ['m1'] }], ALL],
    ['the new one went and a later row has only an edit', [{ new_message_ids: ['m9'] }, { edited_message_ids: ['m1'] }], ALL],
    ['the only row has the old path of the chat', [{ path: 'Chats/Old/2026-12-01.md', new_message_ids: ['m30'] }], 'from 08:30 on, first message_id `m30`'],
    ['one row does not name its messages', [{ what: ['content'] }, { new_message_ids: ['m30'] }], ALL],
    ['the first row names them and the next does not', [{ new_message_ids: ['m30'] }, { what: ['content'] }], ALL],
    ['no row names the note', [], ALL],
    ['only another note was edited', [{ path: 'Chats/Roof/2026-12-01.md', edited_message_ids: ['m1'] }], ALL],
    ['a line is no row', [{ path: 5 }], ALL],
  ])('when %s', (_, rows, words) => {
    expect(wordsOf(rows)).toBe(words);
  });

  it('are exact only when the ids tell', () => {
    const rows = chatRowsIn([`${lineOf({ edited_message_ids: ['m1'] })}\r\n\r\n`]);
    if (rows === undefined) throw new Error('no rows');

    expect(messagesToRead(NOTE, PATH, rows).isExact).toBe(true);
    expect(messagesToRead(NOTE, 'Chats/Roof/2026-12-01.md', rows).isExact).toBe(false);
  });

  it.each([['{"path":"Chats/Gar'], ['5'], ['null']])('are not known with the damaged line %s', (line) => {
    expect(chatRowsIn([lineOf({ new_message_ids: ['m30'] }), line])).toBeUndefined();
  });

  it('do not come from a text that looks like the lines of a note', () => {
    const text = ['see ### 07:00 · Kim', 'the message_id `m30`', 'message_id `m30` is the one'].join('\n');

    expect(wordsOf([{ new_message_ids: ['m30'] }], `${blockOf('m1', '08:00', text)}\r\n${blockOf('m30', '2026-11-30 23:50')}`)).toBe('from 23:50 on, first message_id `m30`');
  });

  it('have no time without a heading', () => {
    expect(wordsOf([{ new_message_ids: ['m1'] }], 'message_id `m1`')).toBe('from ? on, first message_id `m1`');
  });
});

const fileAt = (time: string): string => `${time.replaceAll(':', '-')}/changes.jsonl`;

describe('the change files after the last closed run', () => {
  const CURSOR = Date.parse('2026-12-01T08:00:00.000Z');
  const DAY = 86_400_000;

  it.each([
    ['six days after it', 6 * DAY, [], false],
    ['a moment later', 6 * DAY + 1, [], true],
    ['with only younger folders', 9 * DAY, [fileAt('2026-12-03T08:00:00.000Z')], true],
    ['with a folder less than one day older', 9 * DAY, [fileAt('2026-11-30T08:00:00.000Z')], true],
    ['with a folder more than one day older', 9 * DAY, [fileAt('2026-12-03T08:00:00.000Z'), fileAt('2026-11-30T07:59:59.999Z')], false],
    ['with a file that is not of a run', 9 * DAY, ['old/changes.jsonl', `x${fileAt('2026-11-01T08:00:00.000Z')}`], true],
  ])('can be gone, %s', (_, age, paths, canBeGone) => {
    expect(canMissRows(paths, CURSOR, new Date(CURSOR + age))).toBe(canBeGone);
  });
});
