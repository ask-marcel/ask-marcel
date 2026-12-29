import { parseCollectRecord } from '../domain/collect-record.ts';
import type { RunState } from '../domain/run-state.ts';
import { timeOfStamp } from '../domain/run-stamp.ts';
import { jsonFieldsOf } from '../domain/utilities/json-fields.ts';
import type { Files } from './ports/files.ts';

// Each run writes its collect to the same file, so `changes` keeps the one of its run in its folder.
export const runCollectPath = (home: string, stamp: string): string => `${home}/runs/${stamp}/collect.json`;
export const summaryPath = (home: string, stamp: string): string => `${home}/runs/${stamp}/changes-summary.json`;
// The last file of `plan`: with it, the owner has the plan of this run. A `plan` that stopped before leaves only `moves.json`.
const planMarkPath = (home: string, stamp: string): string => `${home}/runs/${stamp}/plan-made.json`;

// `needsPlan` comes from `changes` of 1.2.0 on: a run that began with an older version has no such field, and gets no mark.
const asksForPlan = async (files: Files, home: string, stamp: string): Promise<boolean> => {
  const summary = await files.readText(summaryPath(home, stamp));
  return summary.ok && jsonFieldsOf(summary.value)['needsPlan'] === true;
};

export const needsPlan = async (files: Files, home: string, stamp: string): Promise<boolean> => {
  const mark = await files.readText(planMarkPath(home, stamp));
  return !mark.ok && (await asksForPlan(files, home, stamp));
};

// The mark for the end of the list of files that `plan` writes, or no file when no one asks for it.
export const planMark = async (files: Files, home: string, stamp: string): Promise<ReadonlyArray<readonly [string, string]>> =>
  (await asksForPlan(files, home, stamp)) ? [[planMarkPath(home, stamp), '{}\n']] : [];

// The end of the collect of a run, as a time in ms, or NaN when its folder does not give it, or when `done` cannot close it:
// the store was not updated. An older version kept no collect before the close: then the start of the run counts.
const endOf = async (files: Files, home: string, stamp: string): Promise<number> => {
  const text = await files.readText(runCollectPath(home, stamp));
  if (!text.ok && text.error.kind === 'not-found') {
    const summary = await files.readText(summaryPath(home, stamp));
    return summary.ok ? Date.parse(timeOfStamp(stamp)) : Number.NaN;
  }
  const record = parseCollectRecord(text.ok ? text.value : '');
  return record.ok && record.value.ok ? Date.parse(record.value.endedAt) : Number.NaN;
};

// The folders of the runs that can still be closed, or whose receipt can still come: no later run closed. `only`: without the
// run that closed last.
export const liveRuns = async (files: Files, home: string, state: RunState | undefined, only?: 'open'): Promise<ReadonlyArray<string>> => {
  const listed = await files.listEntries(`${home}/runs`);
  const cursor = state === undefined ? 0 : Date.parse(state.cursor);
  const isLive = (end: number): boolean => (only === 'open' ? end > cursor : end >= cursor);
  const names = listed.ok ? listed.value.map(({ name }) => name) : [];
  const found = await Promise.all(names.map(async (name) => (isLive(await endOf(files, home, name)) ? name : [])));
  return found.flat();
};

// Is there a run beside the one of `stamp` that gave its changes, and that is open or closed last? `only`: one that is open.
export const isOtherRun = async (files: Files, home: string, state: RunState | undefined, stamp: string, only?: 'open'): Promise<boolean> => {
  const live = await liveRuns(files, home, state, only);
  const others = live.filter((one) => one !== stamp);
  const summaries = await Promise.all(others.map(async (one) => files.readText(summaryPath(home, one))));
  return summaries.some((summary) => summary.ok);
};

// What the owner knows of a run: nothing, because `changes` did not run; its news, by its plan (each plan writes the move
// list of the run); or that there is none.
export const toldOf = async (files: Files, home: string, stamp: string): Promise<'no changes' | 'no plan' | 'told'> => {
  const summary = await files.readText(summaryPath(home, stamp));
  if (!summary.ok && summary.error.kind === 'not-found') return 'no changes';
  if (summary.ok && jsonFieldsOf(summary.value)['nothingNew'] === true) return 'told';
  const moves = await files.readText(`${home}/runs/${stamp}/moves.json`);
  return moves.ok ? 'told' : 'no plan';
};
