import { expect, it } from 'bun:test';
import type { Batch, FileLine } from './batch-file.ts';
import { madeBefore, parseBatch, repeatOf } from './batch-file.ts';

const BASE: FileLine = {
  n: 1,
  kind: 'task',
  command: 'apply-todo-ops',
  options: {},
  op: null,
  thread: null,
  from: null,
  last: null,
  messages: [],
  title: 'Send the offer',
  why: 'A promise.',
  state: 'done',
  before: [null],
  reason: null,
  runId: null,
  writtenAt: null,
  changes: [],
  logged: false,
  undo: null,
};
const batchWith = (line: FileLine): Batch => {
  const collect = { collectStartedAt: '2026-12-17T08:00:00.000Z', collectedAt: '2026-12-17T08:20:00.000Z' };
  return { version: 1, id: 'friday', run: 'C:/work/.marcel/runs/2026-12-17T08-00-00Z', ...collect, apply: null, lines: [line] };
};
const lineOf = (fields: Partial<FileLine>): FileLine => ({ ...BASE, ...fields });
const planner = (options: Readonly<Record<string, string>>): FileLine => lineOf({ command: 'create-planner-task', options });
const draftOf = (options: Readonly<Record<string, string>>): FileLine => lineOf({ kind: 'calendar', command: 'create-calendar-draft', options });
const MADE = 'the batch friday made this task already';

// An agent writes the fields new in each run, so their order says nothing.
it('a To Do task is the same one with its fields in another order, also inside a field; another title, or another order of a list, is another task', () => {
  const made = batchWith(lineOf({ op: { op: 'add', list: 'Tasks', title: 'Send the offer', due: '2026-12-18', repeat: { every: 'week', on: ['mon', 'fri'] } } }));
  const again = { due: '2026-12-18', title: 'Send the offer', list: 'Tasks', op: 'add' };

  expect(madeBefore(lineOf({ op: { repeat: { on: ['mon', 'fri'], every: 'week' }, ...again } }), [made])).toStartWith(MADE);
  expect(madeBefore(lineOf({ op: { repeat: { on: ['fri', 'mon'], every: 'week' }, ...again } }), [made])).toBeUndefined();
  expect(madeBefore(lineOf({ op: { repeat: { on: ['mon', 'fri'], every: 'week' }, ...again, title: 'Send the bill' } }), [made])).toBeUndefined();
});

it('a Planner task is the same one with its options in another order; in another plan it is another task', () => {
  const made = batchWith(planner({ plan: 'P1', title: 'Send the offer', due: '2026-12-18' }));

  expect(madeBefore(planner({ due: '2026-12-18', title: 'Send the offer', plan: 'P1' }), [made])).toStartWith(MADE);
  expect(madeBefore(planner({ due: '2026-12-18', title: 'Send the offer', plan: 'P2' }), [made])).toBeUndefined();
});

it('a line of the same run is a repeat with its fields in another order', () => {
  const made = batchWith(draftOf({ subject: 'Prep', start: '2026-12-18T09:00' }));

  expect(repeatOf(draftOf({ start: '2026-12-18T09:00', subject: 'Prep' }), [made])).toBe('the batch friday did this line');
  expect(repeatOf(draftOf({ start: '2026-12-18T10:00', subject: 'Prep' }), [made])).toBeUndefined();
});

it('a batch file of an older version is compared by its fields as they stand in it: no key is in the file', () => {
  const op = { title: 'Send the offer', op: 'add', due: '2026-12-18', list: 'Tasks' };
  const before = batchWith(lineOf({ op }));
  const old = parseBatch(JSON.stringify(before));

  expect(old.ok && madeBefore(lineOf({ op: { op: 'add', list: 'Tasks', title: 'Send the offer', due: '2026-12-18' } }), [old.value])).toStartWith(MADE);
});
