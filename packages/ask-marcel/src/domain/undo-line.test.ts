import { describe, expect, it } from 'bun:test';
import type { FileLine } from './batch-file.ts';
import { afterUndo, hasNoUndo, isUndoable, readUndoAnswer, undoLogLinesOf } from './undo-line.ts';

const AT = '2026-12-18T10:00:00.000Z';
const MOVED = { action: 'move-message', target: '/me/messages/AAMk-9', after: { messageId: 'AAMk-9' }, undo: 'move back' };
const TASK = { action: 'create-task', target: '/me/todo/lists/L1/tasks/T1', after: { listId: 'L1', taskId: 'T1' }, undo: 'delete' };

const answer = (changes: ReadonlyArray<unknown>, more: object = {}): string => JSON.stringify({ ok: true, data: { runId: 'r1', command: 'x', applied: true, changes, ...more } });
const failure = (fields: object): string => JSON.stringify({ ok: false, error: 'no', ...fields });

const MOVE: FileLine = {
  n: 3,
  kind: 'move',
  command: 'move-mail-message',
  options: { to: 'Waiting' },
  op: null,
  thread: 'a.md',
  from: 'Inbox',
  last: '2026-12-17T07:00:00.000Z',
  messages: [
    { id: 'AAMk-1', key: '<a1@x>' },
    { id: 'AAMk-2', key: '<a2@x>' },
  ],
  title: 'A thread',
  why: 'Waits for an answer.',
  state: 'done',
  before: [],
  reason: null,
  runId: 'r1',
  writtenAt: '2026-12-17T09:30:00.000Z',
  changes: [
    { before: { messageId: 'AAMk-1' }, after: { messageId: 'AAMk-9' } },
    { before: { messageId: 'AAMk-2' }, after: { messageId: 'AAMk-8' } },
  ],
  logged: true,
  undo: null,
};
const ADDED: FileLine = { ...MOVE, n: 1, kind: 'task', command: 'apply-todo-ops', options: {}, op: { op: 'add' }, thread: null, from: null, last: null, messages: [] };

const undone = (text: string): FileLine => {
  const read = readUndoAnswer(text, true);
  if (read.kind === 'stopped') throw new Error(read.message);
  return afterUndo(MOVE, read, AT);
};

describe('the answer of an undo', () => {
  it('each change undone or already undone puts the line back, with the new ids', () => {
    const changes = [
      { ...MOVED, status: 'undone', now: { messageId: 'AAMk-20' } },
      { ...MOVED, status: 'already-undone' },
    ];
    expect(undone(answer(changes))).toMatchObject({
      state: 'undone',
      undo: {
        at: AT,
        reason: null,
        logged: false,
        items: [
          { after: { messageId: 'AAMk-9' }, status: 'undone', reason: null, now: { messageId: 'AAMk-20' } },
          { status: 'already-undone', now: null },
        ],
      },
    });
  });

  it('a change that is changed, missing or failed makes the line undo-partial, with each reason', () => {
    const changes = [
      { ...MOVED, status: 'undone' },
      { ...MOVED, status: 'changed', reason: 'The item changed after the run.' },
      { ...MOVED, status: 'missing' },
      { ...MOVED, status: 'failed', reason: 'the mailbox is busy' },
    ];
    expect(undone(answer(changes))).toMatchObject({
      state: 'undo-partial',
      undo: { reason: 'changed: The item changed after the run.; missing: no reason; failed: the mailbox is busy' },
    });
  });

  it('the dry run of an undo is complete when each change will be undone', () => {
    expect(readUndoAnswer(answer([{ ...MOVED, status: 'will-undo' }]), false)).toMatchObject({ kind: 'answered', complete: true, reason: null });
    expect(readUndoAnswer(answer([{ ...MOVED, status: 'undone' }]), false)).toMatchObject({ complete: false, reason: 'undone: no reason' });
    expect(readUndoAnswer(answer([{ ...MOVED, status: 'will-undo' }]), true)).toMatchObject({ complete: false });
  });

  it('a run already undone is undone; an old or unknown run keeps the state; no sign-in stops; an answer that cannot be read stays undoing', () => {
    expect(undone(failure({ errorCode: 'run_already_undone' }))).toMatchObject({
      state: 'undone',
      undo: { reason: 'the write tool had put it back before', items: [], logged: true },
    });
    expect(undone(failure({ error: 'too old', errorCode: 'run_expired' }))).toMatchObject({ state: 'done', undo: { at: AT, reason: 'too old', items: [], logged: true } });
    expect(undone(failure({ error: 'no run', errorCode: 'run_not_found' }))).toMatchObject({ state: 'done', undo: { reason: 'no run' } });
    for (const errorCode of ['not_authenticated', 'auth_cancelled'])
      expect(readUndoAnswer(failure({ error: 'sign in', errorCode }), true)).toEqual({ kind: 'stopped', message: 'sign in' });
    expect(undone(failure({ error: 'a network error', errorCode: 'network_error' }))).toMatchObject({ state: 'undoing', undo: { reason: 'a network error' } });
    for (const text of ['not json', '{"ok":true,"data":{}}', '{"ok":false}'])
      expect(undone(text)).toMatchObject({ state: 'undoing', undo: { reason: 'ask-marcel-office-write gave no answer that the code can read' } });
  });

  it('an undo that the journal of the write tool could not record is undone, with that reason', () => {
    expect(undone(answer([{ ...MOVED, status: 'undone' }], { warning: 'the disk is full' }))).toMatchObject({
      state: 'undone',
      undo: { reason: 'the journal of the write tool does not know this undo' },
    });
  });

  it('a line that was undoing at a stop names each item that did not come back as possibly put back', () => {
    const read = readUndoAnswer(
      answer([
        { ...MOVED, status: 'missing' },
        { ...MOVED, status: 'changed' },
        { ...MOVED, status: 'failed', reason: 'busy' },
      ]),
      true
    );
    if (read.kind === 'stopped') throw new Error('stopped');
    const line = afterUndo({ ...MOVE, state: 'undoing', undo: { at: AT, reason: 'timed out', items: [], logged: true } }, read, AT);
    const stop = 'possibly put back at the stop: look at the item';
    expect(line).toMatchObject({ state: 'undo-partial', undo: { reason: `missing: ${stop}; changed: ${stop}; failed: busy` } });
  });

  it('only a done, partial, undo-partial or undoing line with a run id has an undo; unknown and no run id have none', () => {
    const states = ['done', 'partial', 'undo-partial', 'undoing', 'planned', 'refused', 'left-out', 'stayed', 'failed', 'undone', 'unknown', 'started'] as const;
    expect(states.filter((state) => isUndoable({ ...MOVE, state }))).toEqual(['done', 'partial', 'undo-partial', 'undoing']);
    expect(isUndoable({ ...MOVE, runId: null })).toBe(false);
    expect(states.filter((state) => hasNoUndo({ ...MOVE, state }))).toEqual(['unknown', 'started']);
    expect(states.filter((state) => hasNoUndo({ ...MOVE, state, runId: null }))).toEqual(['done', 'partial', 'unknown', 'started']);
  });
});

describe('the write log of an undo', () => {
  const items = (status: string, ...after: ReadonlyArray<unknown>): FileLine['undo'] => ({
    at: AT,
    reason: null,
    logged: false,
    items: after.map((one) => ({ after: one, status, reason: null, now: null })),
  });
  const LOG = { at: AT, batch: 'B1', runId: 'r1' };

  it('a mail that came back is named by its key, with the folder of before', () => {
    const line = { ...MOVE, undo: items('undone', { messageId: 'AAMk-8' }, { messageId: 'AAMk-7' }) };
    expect(undoLogLinesOf(line, 'B1')).toEqual([{ ...LOG, kind: 'mail-moved-back', key: '<a2@x>', folder: 'Inbox' }]);
  });

  it('a task and a calendar draft are named by their id; an item that did not come back has no line', () => {
    const task = (op: string): FileLine => ({ ...ADDED, op: { op }, undo: items('undone', { taskId: 'T1' }) });
    expect(undoLogLinesOf(task('add'), 'B1')).toEqual([{ ...LOG, kind: 'task-removed', id: 'T1' }]);
    expect(undoLogLinesOf(task('update'), 'B1')).toEqual([{ ...LOG, kind: 'task-changed-back', id: 'T1' }]);
    const draft = (command: string): FileLine => ({ ...ADDED, kind: 'calendar', command, op: null, undo: items('undone', { eventId: 'E1' }) });
    expect(undoLogLinesOf(draft('create-calendar-draft'), 'B1')).toEqual([{ ...LOG, kind: 'calendar-draft-removed', id: 'E1' }]);
    expect(undoLogLinesOf(draft('update-calendar-draft'), 'B1')).toEqual([{ ...LOG, kind: 'calendar-draft-changed-back', id: 'E1' }]);
    expect(undoLogLinesOf({ ...ADDED, undo: items('changed', TASK.after) }, 'B1')).toEqual([]);
    expect(undoLogLinesOf({ ...ADDED, undo: null }, 'B1')).toEqual([]);
  });
});
