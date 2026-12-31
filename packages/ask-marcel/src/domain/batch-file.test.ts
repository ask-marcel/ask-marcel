import { describe, expect, it } from 'bun:test';
import type { Batch, FileLine } from './batch-file.ts';
import { isOpen, leaveOut, madeBefore, parseBatch, repeatOf, resumed } from './batch-file.ts';

const OP = { op: 'add', list: 'Tasks', title: 'Send the offer' };
const NO_MAIL = { thread: null, from: null, last: null, messages: [] };
const NOT_WRITTEN = { runId: null, writtenAt: null, changes: [], logged: false, undo: null };
const PLANNED = { state: 'planned', before: [null], reason: null };
const TASK = { n: 1, kind: 'task', command: 'apply-todo-ops', options: {}, op: OP, ...NO_MAIL, title: 'Send the offer', why: 'A promise.', ...PLANNED };
const DRAFT = { ...TASK, n: 2, kind: 'calendar', command: 'create-calendar-draft', options: { subject: 'Prep' }, op: null, title: 'Prep' };
const MOVE = {
  ...TASK,
  n: 3,
  kind: 'move',
  command: 'move-mail-message',
  options: { to: 'Waiting' },
  op: null,
  thread: 'Mailbox/a.md',
  from: 'Inbox',
  last: '2026-12-16T08:00:00Z',
  messages: [{ id: 'AAMk-a', key: '<a@mail>' }],
  title: 'The offer',
};
const FILE = {
  version: 1,
  id: '2026-12-17T09-15-00Z',
  run: 'C:/work/.marcel/runs/2026-12-17T08-00-00Z',
  collectStartedAt: '2026-12-17T08:00:00.000Z',
  collectedAt: '2026-12-17T08:20:00.000Z',
};

const parse = (lines: unknown, fields: object = {}): unknown => parseBatch(JSON.stringify({ ...FILE, lines, ...fields }));
const second = (fields: object): unknown => parse([TASK, { ...DRAFT, ...fields }]);
const third = (fields: object): unknown => parse([TASK, DRAFT, { ...MOVE, ...fields }]);
const refused = (message: string): unknown => ({ ok: false, error: { message } });
const NOT_A_BATCH = refused('not a write batch of this version');

const batchOf = (...states: ReadonlyArray<FileLine['state']>): Batch => {
  const lines = states.map((state, at) => ({ ...TASK, ...NOT_WRITTEN, n: at + 1, state, op: { ...OP, title: `Task ${at + 1}` } }) as FileLine);
  return { ...FILE, version: 1, apply: null, lines };
};
const statesOf = (batch: Batch): ReadonlyArray<string> => batch.lines.map((line) => line.state);

describe('the file of a write batch', () => {
  it('a batch of write plan gives its lines, with no write yet; the result of an earlier start stays', () => {
    const done = { ...MOVE, state: 'done', runId: 'r1', writtenAt: '2026-12-17T09:20:00.000Z', changes: [{ before: {}, after: {} }], logged: true };

    expect(parse([TASK, DRAFT, MOVE])).toEqual({
      ok: true,
      value: { ...FILE, apply: null, lines: [TASK, DRAFT, MOVE].map((line) => ({ ...line, ...NOT_WRITTEN })) },
    });
    expect(parse([TASK, DRAFT, done], { apply: { pid: 7, at: '2026-12-17T09:20:00.000Z' } })).toMatchObject({
      ok: true,
      value: { apply: { pid: 7, at: '2026-12-17T09:20:00.000Z' }, lines: [{}, {}, done] },
    });
  });

  it('a text that is not a batch is refused', () => {
    for (const text of ['', '[]', '{}']) {
      const read: unknown = parseBatch(text);
      expect([text, read]).toEqual([text, NOT_A_BATCH]);
    }
    expect(parse([TASK], { version: 2 })).toEqual(NOT_A_BATCH);
    expect(parse([TASK], { id: 3 })).toEqual(NOT_A_BATCH);
    expect(parse([TASK], { run: '' })).toEqual(NOT_A_BATCH);
    expect(parse([TASK], { collectStartedAt: 'x' })).toEqual(NOT_A_BATCH);
    expect(parse([TASK], { collectedAt: undefined })).toEqual(NOT_A_BATCH);
    expect(parse({})).toEqual(NOT_A_BATCH);
    expect(parse([TASK], { apply: { pid: 'x', at: FILE.collectedAt } })).toEqual(NOT_A_BATCH);
    expect(parse([TASK], { apply: { pid: 7, at: 'x' } })).toEqual(NOT_A_BATCH);
  });

  it('a line that write plan does not write is refused with its number: an agent can edit the file', () => {
    expect(second({ n: 5 })).toEqual(refused('line 2: the lines are not in order'));
    expect(second({ state: 'ready' })).toEqual(refused('line 2: unknown state ready'));
    expect(second({ before: null })).toEqual(refused('line 2: is not complete'));
    expect(second({ title: 4 })).toEqual(refused('line 2: is not complete'));
    expect(second({ command: 'delete-calendar-draft' })).toEqual(refused('line 2: the command delete-calendar-draft is not for a batch'));
    expect(second({ kind: 'task', command: 'create-planner-task', options: { 'notify-others': 'true' } })).toEqual(refused('line 2: the option notify-others is not for a batch'));
    expect(second({ kind: 'task', op: { ...OP, op: 'delete' } })).toEqual(refused('line 2: the op delete is not for a batch'));
    expect(third({ messages: [] })).toEqual(refused('line 3: is not a mail move'));
    expect(third({ messages: [{ id: 'AAMk-a\nAAMk-b', key: '<a@mail>' }] })).toEqual(refused('line 3: is not a mail move'));
    expect(third({ options: {} })).toEqual(refused('line 3: is not a mail move'));
    expect(third({ last: 'x' })).toEqual(refused('line 3: is not a mail move'));
    expect(third({ options: { to: 'Outbox' } })).toEqual(refused('line 3: a batch never moves mail to Outbox'));
    expect(third({ options: { to: 'Outbox' }, state: 'refused' })).toMatchObject({ ok: true });
  });

  it('the command and the options of a line come from its kind, not from the file', () => {
    const changed = parse([{ ...TASK, command: 'delete-todo-task', options: { x: 'y' } }, DRAFT, { ...MOVE, command: 'send-mail', options: { to: 'Waiting', x: 'y' } }]);

    expect(changed).toMatchObject({ ok: true, value: { lines: [{ command: 'apply-todo-ops', options: {} }, {}, { command: 'move-mail-message' }] } });
    expect(changed).toHaveProperty('value.lines.2.options', { to: 'Waiting' });
  });
});

describe('the lines that the owner takes out', () => {
  it('a line that is not written becomes left-out; a refused line stays refused', () => {
    const left = leaveOut(batchOf('planned', 'planned', 'stayed', 'failed', 'left-out', 'refused'), [2, 3, 4, 5, 6]);

    expect(left.ok && statesOf(left.value)).toEqual(['planned', 'left-out', 'left-out', 'left-out', 'left-out', 'refused']);
  });

  it('a number that the batch does not have, or a line that is written or possibly written, is refused', () => {
    const batch = batchOf('planned', 'done', 'partial', 'unknown');

    expect(leaveOut(batch, [1, 9])).toEqual({ ok: false, error: { message: 'the batch has no line 9' } });
    expect(leaveOut(batch, [2])).toEqual({ ok: false, error: { message: 'line 2 is done: write undo puts it back, not --without' } });
    for (const n of [3, 4]) expect(leaveOut(batch, [n]).ok).toBe(false);
  });
});

describe('a batch that starts again', () => {
  it('a line that started and gave no answer becomes unknown, and each other line stays as it is', () => {
    const batch = resumed(batchOf('done', 'started', 'planned'));

    expect(statesOf(batch)).toEqual(['done', 'unknown', 'planned']);
    expect(batch.lines[1]?.reason).toBe('the write started and gave no answer: look at the item');
  });

  it('only a planned, a failed and a stayed line can still be written', () => {
    const states: ReadonlyArray<FileLine['state']> = ['planned', 'failed', 'stayed', 'refused', 'left-out', 'started', 'unknown', 'done', 'partial'];

    expect(
      batchOf(...states)
        .lines.filter((line) => isOpen(line))
        .map((line) => line.state)
    ).toEqual(['planned', 'failed', 'stayed']);
  });

  it('a line that a different batch did, or possibly did, names that batch; a line that it did not write does not', () => {
    const other: Batch = { ...batchOf('done', 'partial', 'unknown', 'started', 'planned', 'failed'), id: 'other' };
    const reasons = batchOf('planned', 'planned', 'planned', 'planned', 'planned', 'planned').lines.map((line) => repeatOf(line, [batchOf('planned'), other]));

    expect(reasons).toEqual([
      'the batch other did this line',
      'the batch other did a part of this line',
      'the batch other possibly did this line',
      'the batch other possibly did this line',
      undefined,
      undefined,
    ]);
  });
});

describe('a batch after write undo', () => {
  const UNDO = { at: '2026-12-18T10:00:00.000Z', reason: null, items: [{ after: { taskId: 'T1' }, status: 'undone', reason: null, now: null }], logged: true };

  it('the states of an undo and the result of the last undo are read; an undo with no time is not', () => {
    const undone = { ...TASK, state: 'undone', runId: 'r1', undo: UNDO };

    expect(parse([undone, { ...DRAFT, state: 'undoing', runId: 'r2' }, { ...MOVE, state: 'undo-partial', runId: 'r3' }])).toMatchObject({
      ok: true,
      value: {
        lines: [
          { state: 'undone', undo: UNDO },
          { state: 'undoing', undo: null },
          { state: 'undo-partial', undo: null },
        ],
      },
    });
    expect(parse([{ ...undone, undo: { ...UNDO, at: 'today' } }])).toMatchObject({ ok: true, value: { lines: [{ undo: null }] } });
    expect(parse([{ ...undone, undo: { at: UNDO.at, items: [{ status: 7 }] } }])).toMatchObject({
      ok: true,
      value: { lines: [{ undo: { at: UNDO.at, reason: null, items: [{ after: undefined, status: '7', reason: null, now: null }], logged: false } }] },
    });
  });

  it('write apply passes over a line that write undo touched, and --without refuses it', () => {
    const batch = batchOf('undoing', 'undone', 'undo-partial');

    expect(batch.lines.filter((line) => isOpen(line))).toEqual([]);
    expect(statesOf(resumed(batch))).toEqual(['undoing', 'undone', 'undo-partial']);
    expect(leaveOut(batch, [2])).toEqual({ ok: false, error: { message: 'line 2 is undone: write apply passes over it' } });
    for (const n of [1, 3]) expect(leaveOut(batch, [n]).ok).toBe(false);
  });

  it('a line that a different batch put back is not a repeat; one that it possibly did not put back is', () => {
    const other: Batch = { ...batchOf('undone', 'undoing', 'undo-partial'), id: 'other' };
    const reasons = batchOf('planned', 'planned', 'planned').lines.map((line) => repeatOf(line, [other]));

    expect(reasons).toEqual([undefined, 'the batch other possibly did this line', 'the batch other did a part of this line']);
  });
});

const taskLine = (fields: object): FileLine => ({ ...TASK, ...NOT_WRITTEN, ...fields }) as FileLine;

const madeIn = (fields: object, state: FileLine['state'] = 'done'): string | undefined =>
  madeBefore(taskLine(fields), [batchOf('done'), { ...batchOf(), id: 'friday', lines: [taskLine({ ...fields, state })] }]);

it('a new task with a date that an earlier batch made is To Do or Planner; a task with no date, a change of a task and a calendar draft are not', () => {
  const planner = { op: null, command: 'create-planner-task', options: { title: 'Send the offer', due: '2026-12-18' } };
  const update = { ...planner, command: 'update-planner-task' };
  const again = 'the batch friday made this task already. If the owner deleted it and says yes to a new one, propose it with another title or date, or he makes it by hand';

  expect([{ op: { ...OP, due: '2026-12-18' } }, planner].map((fields) => madeIn(fields))).toEqual([again, again]);
  const others = [{}, { op: { ...OP, op: 'update', due: '2026-12-18' } }, { ...planner, options: { title: 'Send the offer' } }, update, DRAFT];
  expect(others.map((fields) => madeIn(fields))).toEqual([undefined, undefined, undefined, undefined, undefined]);
});

it('only a task that was really made counts as made', () => {
  const states: ReadonlyArray<FileLine['state']> = [
    'done',
    'partial',
    'planned',
    'failed',
    'stayed',
    'refused',
    'left-out',
    'started',
    'unknown',
    'undoing',
    'undone',
    'undo-partial',
  ];

  expect(states.filter((state) => madeIn({ op: { ...OP, due: '2026-12-18' } }, state) !== undefined)).toEqual(['done', 'partial']);
});
