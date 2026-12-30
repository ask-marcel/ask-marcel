import { describe, expect, it } from 'bun:test';
import { applyOperations, parseOperations } from './item-ops.ts';
import type { ItemBook } from './items.ts';

const NOW = '2026-12-30T08:00:00.000Z';
const TASK = { op: 'add', kind: 'task', title: 'The crane check', keys: { task: 'TASK-1' } };

const after = (...operations: ReadonlyArray<unknown>): ItemBook & { readonly results: ReadonlyArray<string> } => {
  const parsed = parseOperations(JSON.stringify({ operations }));
  if (!parsed.ok) throw new Error(parsed.error.message);
  const done = applyOperations({ nextId: 1, items: [] }, parsed.value, NOW);
  if (!done.ok) throw new Error(done.error.message);
  return { ...done.value.book, results: done.value.changes.map(({ id, result }) => `${id} ${result}`) };
};
const waits = { op: 'update', id: 1, kind: 'waiting', who: 'Kai Test' };

describe('one To Do task is one open item', () => {
  it('a task that waits for another person stays one item, and stays waiting, when the next run adds the task again', () => {
    const { items, results } = after(TASK, waits, { ...TASK, title: 'Crane check', due: '2027-01-04' });

    expect(results).toEqual(['1 created', '1 updated', '1 updated']);
    expect(items).toMatchObject([{ id: 1, kind: 'waiting', state: 'open', title: 'Crane check', due: '2027-01-04', who: 'Kai Test' }]);
  });

  it('an open item of the same kind goes first', () => {
    const { results } = after({ ...TASK, kind: 'waiting' }, { ...TASK, id: 2 }, TASK);

    expect(results).toEqual(['1 created', '2 created', '2 updated']);
  });

  it('a closed item, another task, another key and an item with no task stay apart', () => {
    expect(after(TASK, waits, { op: 'close', id: 1, state: 'no-answer' }, TASK).results.at(-1)).toBe('2 created');
    expect(after(TASK, waits, { ...TASK, keys: { task: 'TASK-2' } }).results.at(-1)).toBe('2 created');
    expect(after({ ...TASK, kind: 'waiting', keys: { thread: 'T' } }, { ...TASK, keys: { thread: 'T' } }).results.at(-1)).toBe('2 created');
    expect(after({ op: 'add', kind: 'waiting', title: 'x' }, { op: 'add', kind: 'task', title: 'x' }).results.at(-1)).toBe('2 created');
  });

  it('another kind of work on the same task is an item of its own', () => {
    expect(after(TASK, { ...TASK, kind: 'decision' }).results).toEqual(['1 created', '2 created']);
  });
});
