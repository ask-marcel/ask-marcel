import type { Batch, FileLine, LineState } from './batch-file.ts';

// What the batches of a run did, for the plan that is made again after `write apply`: the plan is written before the batch, so it says
// "proposed". While the owner gave no answer, there is nothing to tell: the plan stays as it is.

// done: the change is in Microsoft 365. asked: it waits for an answer, or for the next start. not-done: it is where it was.
// unsure: a part of it, or nobody knows.
export type Told = 'asked' | 'done' | 'not-done' | 'unsure';
export type Written = {
  // Each calendar draft that the run asked to change, by its event id.
  readonly drafts: ReadonlyMap<string, Told>;
  // Each mail move that the run asked for, by `moveKey`.
  readonly moves: ReadonlyMap<string, Told>;
};

export const NOTHING_WRITTEN: Written = { drafts: new Map(), moves: new Map() };

// The name of the source of a move out of a folder with the role inbox.
export const INBOX = 'Inbox';
// A thread can have mails in two folders: each folder is a move of its own.
export const moveKey = (move: { readonly from: string | null; readonly thread: string | null }): string => JSON.stringify([move.from, move.thread]);

// A planned line is not here: it waits.
const TOLD: Readonly<Partial<Record<LineState, Told>>> = {
  refused: 'not-done',
  done: 'done',
  partial: 'unsure',
  started: 'unsure',
  unknown: 'unsure',
  undoing: 'unsure',
  'undo-partial': 'unsure',
  'left-out': 'not-done',
  stayed: 'not-done',
  failed: 'not-done',
  undone: 'not-done',
};

// A later batch of the run lists the finished lines again, and the owner takes them out there: what one batch wrote counts.
const ORDER: ReadonlyArray<Told> = ['done', 'unsure', 'not-done'];
const toldOf = (lines: ReadonlyArray<FileLine>): Told => {
  const told = new Set(lines.map(({ state }) => TOLD[state]));
  return ORDER.find((one) => told.has(one)) ?? 'asked';
};

const toldBy = (lines: ReadonlyArray<FileLine>, nameOf: (line: FileLine) => string): ReadonlyMap<string, Told> =>
  new Map(
    Map.groupBy(lines, (line) => nameOf(line))
      .entries()
      .map(([name, same]) => [name, toldOf(same)])
  );

export const writtenOf = (batches: ReadonlyArray<Batch>): Written => {
  const lines = batches.flatMap((batch) => batch.lines);
  if (lines.every(({ state }) => state === 'planned' || state === 'refused')) return NOTHING_WRITTEN;
  const drafts = toldBy(
    lines.filter(({ command }) => command === 'update-calendar-draft'),
    ({ options }) => options['event-id'] ?? ''
  );
  const moves = toldBy(
    lines.filter(({ kind }) => kind === 'move'),
    (line) => moveKey(line)
  );
  return { drafts, moves };
};
