import { describe, expect, it } from 'bun:test';
import { EMPTY_BOOK, parseItemBook, renderItemBook } from './items.ts';

const GOOD = {
  id: 1,
  kind: 'action',
  state: 'open',
  title: 'Reply on the offer',
  due: '2026-12-08',
  who: null,
  keys: { thread: 'CONV-1' },
  links: { draft: 'https://example.test/d/1' },
  since: '2026-12-07T02:00:00.000Z',
  updated: '2026-12-07T02:00:00.000Z',
  closed: null,
  why: null,
};

const bookOf = (fields: Record<string, unknown>): string => JSON.stringify({ nextId: 2, items: [GOOD, { ...GOOD, id: 2, ...fields }] });

describe('the item file', () => {
  it('a good file comes back as it was, and writes back the same', () => {
    const parsed = parseItemBook(bookOf({}));

    expect(parsed as unknown).toEqual({ ok: true, value: { nextId: 2, items: [GOOD, { ...GOOD, id: 2 }] } });
    expect(parsed.ok && JSON.parse(renderItemBook(parsed.value))).toEqual({ nextId: 2, items: [GOOD, { ...GOOD, id: 2 }] });
    expect(renderItemBook(EMPTY_BOOK)).toBe('{\n  "nextId": 1,\n  "items": []\n}\n');
  });

  it('a file with the keys of an older version is readable, and so is one with each key of now', () => {
    for (const keys of [
      { thread: 'CONV-1', message: '<m@example.test>', draft: 'D', task: 'T', event: 'E' },
      { chat: '19:a@thread.v2', chatMessage: '1796900000001', recording: 'REC-1' },
    ]) {
      const parsed = parseItemBook(bookOf({ keys }));
      expect(parsed.ok && parsed.value.items[1]?.keys).toEqual(keys);
    }
  });

  it('a file with no good nextId or no list of items is refused', () => {
    for (const nextId of [0, 1.5, '1', -1])
      expect(parseItemBook(JSON.stringify({ nextId, items: [] }))).toEqual({ ok: false, error: { message: 'nextId must be a whole number' } });
    expect(parseItemBook(JSON.stringify({ nextId: 1, items: {} }))).toEqual({ ok: false, error: { message: 'no list of items' } });
    expect(parseItemBook(JSON.stringify({ nextId: 1 }))).toEqual({ ok: false, error: { message: 'no list of items' } });
  });

  it('each field of the wrong form makes its item unreadable, and the error gives the place of the item', () => {
    const bad: ReadonlyArray<Record<string, unknown>> = [
      { id: 0 },
      { id: 2.5 },
      { id: '2' },
      { kind: 'idea' },
      { kind: 3 },
      { state: 'closed' },
      { state: null },
      { title: null },
      { since: 1 },
      { updated: undefined },
      { due: 3 },
      { who: 3 },
      { closed: false },
      { why: 1 },
      { keys: null },
      { keys: [] },
      { keys: 'CONV-1' },
      { keys: { folder: 'x' } },
      { keys: { thread: 3 } },
      { links: { other: 'x' } },
      { links: { draft: 3 } },
      { links: null },
    ];
    for (const fields of bad) expect([fields, parseItemBook(bookOf(fields))]).toEqual([fields, { ok: false, error: { message: 'item 2 cannot be read' } }]);
    expect(parseItemBook(JSON.stringify({ nextId: 2, items: ['an item'] }))).toEqual({ ok: false, error: { message: 'item 1 cannot be read' } });
  });
});
