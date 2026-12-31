import { expect, it } from 'bun:test';
import type { Batch, FileLine } from './batch-file.ts';
import { madeBefore } from './batch-file.ts';

const [ADD, DUE] = [{ op: 'add', list: 'Tasks', title: 'Send the offer' }, '2026-12-18'];
const TASK: FileLine = {
  n: 1,
  kind: 'task',
  command: 'apply-todo-ops',
  options: {},
  op: ADD,
  thread: null,
  from: null,
  last: null,
  messages: [],
  title: 'Send the offer',
  why: 'A promise.',
  state: 'planned',
  before: [null],
  reason: null,
  runId: null,
  writtenAt: null,
  changes: [],
  logged: false,
  undo: null,
};
const batchOf = (id: string, line: FileLine): Batch => {
  const run = 'C:/work/.marcel/runs/2026-12-17T08-00-00Z';
  return { version: 1, id, run, collectStartedAt: '2026-12-17T08:00:00.000Z', collectedAt: '2026-12-17T08:20:00.000Z', apply: null, lines: [line] };
};
// The batch of Thursday made another task.
const madeIn = (fields: Partial<FileLine>, state: FileLine['state'] = 'done'): string | undefined => {
  const line = { ...TASK, ...fields };
  return madeBefore(line, [batchOf('thursday', { ...line, state: 'done', op: null, options: { title: 'Other' } }), batchOf('friday', { ...line, state })]);
};

it('a new task with a date that an earlier batch made is To Do or Planner; a task with no date, a change of a task and a calendar draft are not', () => {
  const planner = { op: null, command: 'create-planner-task', options: { title: 'Send the offer', due: DUE } };
  const again = 'the batch friday made this task already. If the owner deleted it and says yes to a new one, propose it with another title or date, or he makes it by hand';

  expect([{ op: { ...ADD, due: DUE } }, planner].map((fields) => madeIn(fields))).toEqual([again, again]);
  const others: ReadonlyArray<Partial<FileLine>> = [
    {},
    { op: { ...ADD, op: 'update', due: DUE } },
    { ...planner, options: { title: 'Send the offer' } },
    { ...planner, command: 'update-planner-task' },
    { kind: 'calendar', command: 'create-calendar-draft', op: null, options: { subject: 'Prep' } },
  ];
  expect(others.map((fields) => madeIn(fields))).toEqual([undefined, undefined, undefined, undefined, undefined]);
});

it('only a task that was really made counts as made', () => {
  const notMade = ['planned', 'failed', 'stayed', 'refused', 'left-out', 'started', 'unknown', 'undoing', 'undone', 'undo-partial'] as const;
  const states: ReadonlyArray<FileLine['state']> = ['done', 'partial', ...notMade];

  expect(states.filter((state) => madeIn({ op: { ...ADD, due: DUE } }, state) !== undefined)).toEqual(['done', 'partial']);
});
