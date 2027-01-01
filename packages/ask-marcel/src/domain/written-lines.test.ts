import { describe, expect, it } from 'bun:test';
import type { Batch, FileLine, LineState } from './batch-file.ts';
import { moveKey, NOTHING_WRITTEN, writtenOf } from './written-lines.ts';

const LINE = { op: null, why: '', before: [], reason: null, runId: null, writtenAt: null, changes: [], logged: false, undo: null, title: 'x', n: 1 };
const NO_MAIL = { thread: null, from: null, last: null, messages: [] };
const moveLine = (thread: string, state: LineState, from = 'Inbox'): FileLine => ({
  ...LINE,
  kind: 'move',
  command: 'move-mail-message',
  options: { to: 'Archive' },
  thread,
  from,
  last: '2026-12-16T08:00:00Z',
  messages: [],
  state,
});
const draftLine = (id: string, state: LineState, command: FileLine['command'] = 'update-calendar-draft'): FileLine => ({
  ...LINE,
  ...NO_MAIL,
  kind: 'calendar',
  command,
  options: { 'event-id': id },
  state,
});
const batchOf = (...lines: ReadonlyArray<FileLine>): Batch => ({
  version: 1,
  id: '2026-12-17T09-15-00Z',
  run: 'r',
  apply: null,
  lines,
  collectStartedAt: '2026-12-17T08:00:00.000Z',
  collectedAt: '2026-12-17T08:20:00.000Z',
});
const movesIn = (...lines: ReadonlyArray<FileLine>): unknown => writtenOf([batchOf(...lines)]).moves;
const inbox = (thread: string): string => moveKey({ from: 'Inbox', thread });
// Each batch has one line on the same calendar draft.
const draftAfter = (...states: ReadonlyArray<LineState>): unknown => {
  const batches = states.map((state) => batchOf(draftLine('ev-1', state), OTHER));
  return Object.fromEntries(writtenOf(batches).drafts);
};
const OTHER = draftLine('ev-2', 'done', 'create-calendar-draft');

describe('what the batches of a run did', () => {
  it('is nothing with no batch, and while the owner gave no answer', () => {
    const waiting = batchOf(moveLine('a', 'planned'), moveLine('b', 'refused'), draftLine('ev-1', 'planned'));

    expect(writtenOf([])).toEqual(NOTHING_WRITTEN);
    expect(writtenOf([waiting])).toEqual(NOTHING_WRITTEN);
  });

  it('names each move that the run asked for, and what came of it', () => {
    const lines = [moveLine('a', 'done'), moveLine('b', 'stayed'), moveLine('a', 'done', 'To do'), moveLine('c', 'planned'), OTHER];

    const moves = new Map([
      [inbox('a'), 'done'],
      [inbox('b'), 'not-done'],
      [moveKey({ from: 'To do', thread: 'a' }), 'done'],
      [inbox('c'), 'asked'],
    ]);

    expect(movesIn(...lines)).toEqual(moves);
    expect(movesIn(OTHER)).toEqual(new Map());
  });

  it.each([
    ['done', 'done'],
    ['planned', 'asked'],
    ...(['partial', 'started', 'unknown', 'undoing', 'undo-partial'] as const).map((state) => [state, 'unsure'] as const),
    ...(['refused', 'left-out', 'stayed', 'failed', 'undone'] as const).map((state) => [state, 'not-done'] as const),
  ] as const)('a calendar draft whose line is "%s" is %s', (state, told) => {
    expect(draftAfter(state)).toEqual({ 'ev-1': told });
  });

  it('what one batch wrote counts, also when a later batch lists it again', () => {
    expect(draftAfter('done', 'left-out')).toEqual({ 'ev-1': 'done' });
    expect(draftAfter('left-out', 'unknown')).toEqual({ 'ev-1': 'unsure' });
    expect(draftAfter('planned', 'undone')).toEqual({ 'ev-1': 'not-done' });
  });
});
