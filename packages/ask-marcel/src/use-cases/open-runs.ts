import { parseCollectRecord } from '../domain/collect-record.ts';
import type { RunState } from '../domain/run-state.ts';
import type { Files } from './ports/files.ts';

// Each run writes its collect to the same file, so `changes` keeps the one of its run in its folder.
export const runCollectPath = (home: string, stamp: string): string => `${home}/runs/${stamp}/collect.json`;
export const summaryPath = (home: string, stamp: string): string => `${home}/runs/${stamp}/changes-summary.json`;

// The end of the collect of a run, as a time in ms, or NaN when its folder does not give it, or when `done` cannot close it:
// the store was not updated.
const endOf = async (files: Files, home: string, stamp: string): Promise<number> => {
  const text = await files.readText(runCollectPath(home, stamp));
  const record = parseCollectRecord(text.ok ? text.value : '');
  return record.ok && record.value.ok ? Date.parse(record.value.endedAt) : Number.NaN;
};

// The folders of the runs that can still be closed, or whose receipt can still come: no later run closed. The oldest first.
export const liveRuns = async (files: Files, home: string, state: RunState | undefined): Promise<ReadonlyArray<string>> => {
  const listed = await files.listEntries(`${home}/runs`);
  const cursor = state === undefined ? 0 : Date.parse(state.cursor);
  const names = listed.ok ? listed.value.map(({ name }) => name).toSorted((one, other) => one.localeCompare(other)) : [];
  const found = await Promise.all(names.map(async (name) => ((await endOf(files, home, name)) >= cursor ? name : [])));
  return found.flat();
};

// The last run that gave its changes and is not closed: its collect, for `done`.
export const openRunCollect = async (files: Files, home: string, state: RunState | undefined): Promise<string | undefined> => {
  const live = await liveRuns(files, home, state);
  const open = await Promise.all(
    live.map(async (stamp) => {
      const summary = await files.readText(summaryPath(home, stamp));
      const isClosed = state !== undefined && (await endOf(files, home, stamp)) === Date.parse(state.cursor);
      return !isClosed && summary.ok ? runCollectPath(home, stamp) : [];
    })
  );
  return open.flat().at(-1);
};
