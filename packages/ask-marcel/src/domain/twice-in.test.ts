import { expect, it } from 'bun:test';
import { twiceIn } from './batch-file.ts';
import type { AskedLine } from './write-batch.ts';

type Line = Pick<AskedLine, 'n' | 'command' | 'options' | 'op' | 'messages'>;
type Before = Parameters<typeof twiceIn>[1][number];
const todo = (n: number, op: Readonly<Record<string, unknown>>): Line => ({ n, command: 'apply-todo-ops', options: {}, op, messages: [] });
const planner = (n: number, options: Readonly<Record<string, string>>): Line => ({ n, command: 'create-planner-task', options, op: null, messages: [] });
const inState = (line: Line, state: Before['state']): Before => ({ ...line, state });
const [OFFER, SAME, BUDGET] = [
  { op: 'add', title: 'Send the offer', due: '2026-12-18' },
  { due: '2026-12-18', title: 'Send the offer', op: 'add' },
  { op: 'add', title: 'Read the budget', due: '2026-12-18' },
];

const second = (one: Line, other: Line, state: Before['state'] = 'planned'): string | undefined => twiceIn(other, [inState(one, state)]);

it('a new task with a date that a line before it makes already is not made two times, in each order of its fields', () => {
  const before = [inState(todo(1, BUDGET), 'planned'), inState(todo(2, OFFER), 'planned')];
  const inPlanner = { title: 'a', due: '2026-12-18' };

  expect(twiceIn(todo(3, SAME), before)).toBe('line 2 of this batch makes the same task already');
  expect(second(planner(1, inPlanner), planner(2, inPlanner))).toBe('line 1 of this batch makes the same task already');
});

it('another task, a refused line before it, and a write that is no new task with a date stay as they are', () => {
  const [noDay, change] = [
    { op: 'add', title: 'Send the offer' },
    { op: 'update', due: '2026-12-18' },
  ];

  expect(second(todo(1, OFFER), todo(2, { ...OFFER, due: '2026-12-19' }))).toBeUndefined();
  expect(second(todo(1, OFFER), todo(2, OFFER), 'refused')).toBeUndefined();
  expect([second(todo(1, noDay), todo(2, noDay)), second(todo(1, change), todo(2, change))]).toEqual([undefined, undefined]);
});
