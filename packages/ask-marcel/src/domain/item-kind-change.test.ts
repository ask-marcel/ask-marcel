import { describe, expect, it } from 'bun:test';
import { applyOperations, parseOperations } from './item-ops.ts';
import type { Item } from './items.ts';

const NOW = '2026-12-08T02:00:00.000Z';
const ACTION: Item = {
  id: 1,
  kind: 'action',
  state: 'open',
  title: 'The offer of Fabrikam',
  due: '2026-12-10',
  who: 'Sender One',
  keys: { thread: 'CONV-1' },
  links: { draft: 'https://example.test/draft/1' },
  since: '2026-12-07T02:00:00.000Z',
  updated: '2026-12-07T02:00:00.000Z',
  closed: null,
  why: 'a mail on 2026-12-07',
};

// The items after an operation, or why the file is refused.
const after = (items: ReadonlyArray<Item>, ...operations: ReadonlyArray<unknown>): unknown => {
  const parsed = parseOperations(JSON.stringify({ operations }));
  if (!parsed.ok) return parsed.error.message;
  const applied = applyOperations({ nextId: items.length + 1, items }, parsed.value, NOW);
  return applied.ok ? applied.value.book.items : applied.error.message;
};

describe('an update with another kind', () => {
  it('keeps the number, the start and each other field of the item', () => {
    for (const kind of ['decision', 'task', 'waiting']) expect(after([ACTION], { op: 'update', id: 1, kind })).toEqual([{ ...ACTION, kind, updated: NOW }]);
  });

  it('can change more fields at the same time', () => {
    expect(after([ACTION], { op: 'update', id: 1, kind: 'decision', title: 'Approve the offer?', why: 'he must choose' })).toEqual([
      { ...ACTION, kind: 'decision', title: 'Approve the offer?', why: 'he must choose', updated: NOW },
    ]);
  });

  it('is refused for a word that is no kind', () => {
    for (const kind of ['idea', null, 3]) expect(after([ACTION], { op: 'update', id: 1, kind })).toBe('operation 1: kind must be action, decision, task or waiting');
  });

  it('is refused for an item that is closed: it is history', () => {
    for (const state of ['done', 'dropped', 'no-answer'] as const)
      expect(after([{ ...ACTION, state, closed: NOW }], { op: 'update', id: 1, kind: 'task' })).toBe(`operation 1: item 1 is ${state}: only an open item can get another kind`);
    expect(after([{ ...ACTION, state: 'done' }], { op: 'update', id: 1, kind: 'action', why: 'x' })).toEqual([{ ...ACTION, state: 'done', why: 'x', updated: NOW }]);
  });

  it('is refused when an open item of that kind has the same key: the same work would be there two times', () => {
    const decision: Item = { ...ACTION, id: 2, kind: 'decision' };
    const twice = 'operation 1: item 2 has the kind decision and the same key: update item 2, and close item 1';

    expect(after([ACTION, decision], { op: 'update', id: 1, kind: 'decision' })).toBe(twice);
    expect(after([{ ...ACTION, keys: {} }, decision], { op: 'update', id: 1, kind: 'decision', keys: { thread: 'CONV-1' } })).toBe(twice);
    expect(after([ACTION, { ...decision, state: 'done' }], { op: 'update', id: 1, kind: 'decision' })).toEqual([
      { ...ACTION, kind: 'decision', updated: NOW },
      { ...decision, state: 'done' },
    ]);
  });

  it('names the way that keeps the work open when the other item of that kind is a no-answer one', () => {
    const decision: Item = { ...ACTION, id: 2, kind: 'decision', state: 'no-answer', closed: NOW };
    const close = { op: 'close', id: 1, state: 'dropped', why: 'it is item 2 now' };
    const states = (...operations: ReadonlyArray<unknown>): ReadonlyArray<string> =>
      (after([ACTION, decision], ...operations) as ReadonlyArray<Item>).map(({ id, kind, state }) => `${id} ${kind} ${state}`);

    expect(after([ACTION, decision], { op: 'update', id: 1, kind: 'decision' })).toBe(
      'operation 1: item 2 has the kind decision and the same key, with the state no-answer: an add with that kind and key opens item 2 again, then close item 1'
    );
    expect(states({ op: 'add', kind: 'decision', title: 'Approve the offer?', keys: { thread: 'CONV-1' } }, close)).toEqual(['1 action dropped', '2 decision open']);
  });
});
