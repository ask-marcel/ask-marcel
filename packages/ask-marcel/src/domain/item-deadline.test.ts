import { describe, expect, it } from 'bun:test';
import { applyOperations, parseOperations } from './item-ops.ts';
import type { Item, ItemBook } from './items.ts';
import { EMPTY_BOOK, parseItemBook, renderItemBook } from './items.ts';

const NOW = '2026-12-08T02:00:00.000Z';
const after = (book: ItemBook, ...operations: ReadonlyArray<unknown>): ItemBook => {
  const parsed = parseOperations(JSON.stringify({ operations }));
  if (!parsed.ok) throw new Error(parsed.error.message);
  const applied = applyOperations(book, parsed.value, NOW);
  if (!applied.ok) throw new Error(applied.error.message);
  return applied.value.book;
};
const itemIn = (book: ItemBook): Item | undefined => book.items[0];
const answerTo = (...operations: ReadonlyArray<unknown>): unknown => {
  const parsed = parseOperations(JSON.stringify({ operations }));
  const applied = parsed.ok ? applyOperations(EMPTY_BOOK, parsed.value, NOW) : parsed;
  return applied.ok ? applied.value.changes.at(-1) : applied;
};
const OFFER = { op: 'add', kind: 'action', title: 'Reply on the offer', due: '2026-12-08', deadline: '2026-12-09', keys: { thread: 'C1' } };

describe('the deadline of an item', () => {
  it('is kept beside the day to do it, in the file too', () => {
    const book = after(EMPTY_BOOK, OFFER);

    expect(itemIn(book)).toMatchObject({ due: '2026-12-08', deadline: '2026-12-09' });
    expect(parseItemBook(renderItemBook(book))).toEqual({ ok: true, value: book });
  });

  it('stays when an update or a second add does not name it, changes with a new day, and goes with null', () => {
    const book = after(EMPTY_BOOK, OFFER);

    expect(itemIn(after(book, { op: 'update', id: 1, due: '2026-12-10' }))).toMatchObject({ due: '2026-12-10', deadline: '2026-12-09' });
    expect(itemIn(after(book, { op: 'add', kind: 'action', title: 'Reply', keys: { thread: 'C1' } }))).toMatchObject({ title: 'Reply', deadline: '2026-12-09' });
    expect(itemIn(after(book, { op: 'update', id: 1, deadline: '2026-12-14' }))).toHaveProperty('deadline', '2026-12-14');
    expect(itemIn(after(book, { op: 'update', id: 1, deadline: null }))).toHaveProperty('deadline', null);
  });

  it('of a task that waits for a person already goes to that item, when it has none or a later one', () => {
    const waiting = { op: 'add', kind: 'waiting', title: 'Waiting for the figures', keys: { task: 'T1' } };
    const task = { op: 'add', kind: 'task', title: 'Figures', deadline: '2026-12-09', keys: { task: 'T1' } };

    expect(after(EMPTY_BOOK, waiting, task).items).toMatchObject([{ kind: 'waiting', title: 'Waiting for the figures', deadline: '2026-12-09' }]);
    expect(itemIn(after(EMPTY_BOOK, { ...waiting, deadline: '2026-12-14' }, task))).toHaveProperty('deadline', '2026-12-09');
    expect(itemIn(after(EMPTY_BOOK, { ...waiting, deadline: null }, task))).toHaveProperty('deadline', '2026-12-09');
    for (const deadline of ['2026-12-14', null, undefined]) {
      expect(itemIn(after(EMPTY_BOOK, { ...waiting, deadline: '2026-12-08' }, { ...task, deadline }))).toHaveProperty('deadline', '2026-12-08');
    }
    expect(itemIn(after(EMPTY_BOOK, waiting, { ...task, deadline: undefined }))).not.toHaveProperty('deadline');
  });

  it('that changes is told with the old one, and a later one that does not count is told too', () => {
    const waiting = { op: 'add', kind: 'waiting', title: 'Waiting for the figures', due: '2026-12-08', deadline: '2026-12-14', keys: { task: 'T1' } };
    const task = { op: 'add', kind: 'task', title: 'Figures', keys: { task: 'T1' } };
    const again = { op: 'add', id: 1, result: 'already-waiting' };

    expect(answerTo(waiting, { ...task, deadline: '2026-12-09' })).toEqual({ ...again, deadlineWas: '2026-12-14' });
    expect(answerTo(waiting, { ...task, deadline: '2026-12-15' })).toEqual({ ...again, laterDeadline: '2026-12-15' });
    for (const deadline of ['2026-12-14', null, undefined]) expect(answerTo(waiting, { ...task, deadline })).toEqual(again);
    expect(answerTo({ ...waiting, deadline: undefined }, { ...task, deadline: '2026-12-09' })).toEqual(again);
    expect(answerTo(OFFER, { ...OFFER, deadline: '2026-12-15' })).toEqual({ op: 'add', id: 1, result: 'updated', deadlineWas: '2026-12-09' });
    expect(answerTo(OFFER, { op: 'update', id: 1, deadline: null })).toEqual({ op: 'update', id: 1, result: 'updated', deadlineWas: '2026-12-09' });
    expect(answerTo(OFFER, { op: 'update', id: 1, title: 'Reply' })).toEqual({ op: 'update', id: 1, result: 'updated' });
  });

  it.each(['tomorrow', '2026-02-30', 9, ''])('must be a day: %p', (deadline) => {
    expect(parseOperations(JSON.stringify({ operations: [{ op: 'update', id: 1, deadline }] }))).toEqual({
      ok: false,
      error: { message: 'operation 1: deadline must be a day YYYY-MM-DD' },
    });
  });

  it('is not in a file of an older version, which is read and written as it is', () => {
    const { deadline, ...old } = itemIn(after(EMPTY_BOOK, OFFER)) ?? {};
    const text = renderItemBook({ nextId: 2, items: [old as Item] });
    const book = parseItemBook(text);

    expect(deadline).toBe('2026-12-09');
    expect(book.ok && renderItemBook(book.value)).toBe(text);
    expect(text).not.toContain('deadline');
  });

  it('that is no text in the file makes it unreadable, as each other field', () => {
    const [item] = after(EMPTY_BOOK, OFFER).items;

    expect(parseItemBook(JSON.stringify({ nextId: 2, items: [{ ...item, deadline: 9 }] }))).toEqual({ ok: false, error: { message: 'item 1 cannot be read' } });
    expect(parseItemBook(JSON.stringify({ nextId: 2, items: [{ ...item, deadline: null }] }))).toHaveProperty('ok', true);
  });
});
