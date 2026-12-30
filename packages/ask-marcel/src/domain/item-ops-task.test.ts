import { describe, expect, it } from 'bun:test';
import type { ItemChange } from './item-ops.ts';
import { applyOperations, parseOperations } from './item-ops.ts';
import type { ItemBook } from './items.ts';

const NOW = '2026-12-30T08:00:00.000Z';
const TASK = { op: 'add', kind: 'task', title: 'The crane check', keys: { task: 'TASK-1' } };

const after = (...operations: ReadonlyArray<unknown>): ItemBook & { readonly results: ReadonlyArray<string>; readonly changes: ReadonlyArray<ItemChange> } => {
  const parsed = parseOperations(JSON.stringify({ operations }));
  if (!parsed.ok) throw new Error(parsed.error.message);
  const done = applyOperations({ nextId: 1, items: [] }, parsed.value, NOW);
  if (!done.ok) throw new Error(done.error.message);
  return { ...done.value.book, changes: done.value.changes, results: done.value.changes.map(({ id, result }) => `${id} ${result}`) };
};
const waits = { op: 'update', id: 1, kind: 'waiting', who: 'Kai Test' };

const lastWith = (chase: string | null, due: string | null | undefined): unknown => after(TASK, { ...waits, due: chase }, { ...TASK, due }).changes.at(-1);

describe('one To Do task is one open item', () => {
  it('a task that waits for a person makes no second item: it keeps its own title and chase date, and the answer says so', () => {
    const changed = { ...waits, title: 'Kai sends the price', due: '2027-01-05' };
    const { items, changes } = after(TASK, changed, { ...TASK, title: 'Order the crane', due: '2026-12-31', links: { context: 'c.md' } });

    expect(changes.at(-1)).toEqual({ op: 'add', id: 1, result: 'already-waiting', taskDue: '2026-12-31' });
    expect(items).toHaveLength(1);
    expect(items).toMatchObject([{ kind: 'waiting', state: 'open', title: 'Kai sends the price', due: '2027-01-05', who: 'Kai Test', links: { context: 'c.md' } }]);
  });

  it('keeps the keys and links that the item has, such as the thread of the chase, and gets only the ones that it has not', () => {
    const chase = { ...TASK, kind: 'waiting', title: 'Kai', keys: { task: 'TASK-1', thread: 'CHASE' }, links: { context: 'chase.md' } };
    const { items } = after(chase, { ...TASK, keys: { task: 'TASK-1', thread: 'FIRST', message: 'M' }, links: { context: 'first.md', draft: 'd' } });

    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({ keys: { task: 'TASK-1', thread: 'CHASE', message: 'M' }, links: { context: 'chase.md', draft: 'd' } });
  });

  it('the answer names the date of the task only when it is earlier than the chase date, or when there is none', () => {
    expect(lastWith('2027-01-05', '2027-01-05')).toEqual({ op: 'add', id: 1, result: 'already-waiting' });
    expect(lastWith('2027-01-05', '2027-01-06')).toEqual({ op: 'add', id: 1, result: 'already-waiting' });
    expect(lastWith('2027-01-05', null)).toEqual({ op: 'add', id: 1, result: 'already-waiting' });
    expect(lastWith(null, '2027-01-06')).toHaveProperty('taskDue', '2027-01-06');
    expect(lastWith(null, null)).toEqual({ op: 'add', id: 1, result: 'already-waiting' });
  });

  it('a decision or an action on the same task keeps its text and its date, in both orders', () => {
    const decision = { ...TASK, kind: 'decision', title: 'Rent or buy the crane?', due: '2026-12-30' };
    const action = { ...TASK, kind: 'action', title: 'Answer Kai', keys: { task: 'TASK-1', thread: 'T' } };
    for (const other of [decision, action]) {
      expect(after(other, TASK).results).toEqual(['1 created', '2 created']);
      expect(after(other, TASK).items[0]).toMatchObject({ kind: other.kind, title: other.title });
      expect(after(TASK, other).results).toEqual(['1 created', '2 created']);
    }
  });

  it('a decision on a task that waits for a person is an item of its own', () => {
    expect(after({ ...TASK, kind: 'waiting' }, { ...TASK, kind: 'decision' }).results).toEqual(['1 created', '2 created']);
  });

  it('an open item goes before a no-answer one: a waiting one, and one of the same kind', () => {
    const noAnswer = { op: 'close', id: 1, state: 'no-answer' };

    expect(after(TASK, noAnswer, { ...TASK, kind: 'waiting' }, TASK).results.at(-1)).toBe('2 already-waiting');
    expect(after(TASK, noAnswer, { ...TASK, id: 2 }, TASK).results.at(-1)).toBe('2 updated');
    expect(after(TASK, noAnswer, TASK).results.at(-1)).toBe('1 reopened');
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
});
