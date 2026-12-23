import type { AskingRun, FailedState } from '../domain/failed-source.ts';
import {
  closedGap,
  failedRowsIn,
  failedStateText,
  givenUpKeysIn,
  isNewlyFailed,
  nextState,
  parseFailedState,
  shownGap,
  toldState,
  withEarlierFailures,
  withoutGivenUp,
  withoutReadGap,
  withoutRefused,
} from '../domain/failed-source.ts';
import { readProblemFile } from '../domain/problem-file.ts';
import { isTime } from '../domain/run-state.ts';
import { jsonFieldsOf } from '../domain/utilities/json-fields.ts';
import type { Files } from './ports/files.ts';
import { syncedSources } from './synced-sources.ts';

// A file that is not there, or that cannot be read, has no text.
const textAt = async (files: Files, path: string): Promise<string> => {
  const text = await files.readText(path);
  return text.ok ? text.value : '';
};

const statePath = (home: string): string => `${home}/failed-sources.json`;

// The state that the last `changes` kept, or nothing when no full update ran yet.
export const failedStateAt = async (files: Files, home: string): Promise<FailedState | undefined> => {
  const text = await files.readText(statePath(home));
  return text.ok ? parseFailedState(text.value) : undefined;
};

// The start of the last full update that got to its end (`at`, ask-marcel-office-sync `docs/change-file.md`). An update that
// stopped does not change it, and neither does a copy of some sources.
const lastUpdate = async (files: Files, store: string): Promise<string | undefined> => {
  const { at } = jsonFieldsOf(await textAt(files, `${store}/.last-update.json`));
  return isTime(at) ? new Date(at).toISOString() : undefined;
};

// What the updates gave up, from each problem file that the store still has. They are read one after the other: a store
// can have hundreds of them.
const givenUpBefore = async (files: Files, store: string): Promise<ReadonlyArray<string>> => {
  const listed = await files.listEntries(`${store}/_runs`);
  const keys = await Array.fromAsync(listed.ok ? listed.value : [], async ({ name }) => givenUpKeysIn(await textAt(files, `${store}/_runs/${name}/problems.jsonl`)));
  return keys.flat();
};

type Update = { readonly at: string; readonly text: string; readonly cursor: string };

// `text`: the problem file of the update that started at `at`.
const stateAfter = async (files: Files, store: string, before: FailedState | undefined, { at, text, cursor }: Update): Promise<FailedState> => {
  const rows = failedRowsIn(text);
  // The state files of the store can be big: read them only when a source fails or failed.
  const kept = rows.length + (before?.sources.length ?? 0) === 0 ? undefined : await syncedSources(files, store);
  const told = withoutRefused(withoutGivenUp(before, text), readProblemFile('', text).whole, kept);
  const state = nextState(told, at, rows, cursor, kept);
  return isNewlyFailed(state) ? withEarlierFailures(state, await givenUpBefore(files, store)) : state;
};

// The state after the last full update. An update with no problem writes no problem file, so with none each source works.
// When the program cannot tell, the state stays as it was.
const currentState = async (files: Files, store: string, before: FailedState | undefined, cursor: string): Promise<FailedState | undefined> => {
  const at = await lastUpdate(files, store);
  if (at === undefined || at === before?.at) return before;
  const problems = await files.readText(`${store}/_runs/${at.replaceAll(':', '-')}/problems.jsonl`);
  if (!problems.ok && problems.error.kind !== 'not-found') return before;
  const text = problems.ok ? problems.value : '';
  return stateAfter(files, store, before, { at, text, cursor });
};

const writeState = async (files: Files, home: string, state: FailedState, before: FailedState | undefined): Promise<void> => {
  if (state !== before) await files.writeText(statePath(home), failedStateText(state));
};

// For `changes`: the sources of the store that fail as a whole, and the gap that the run must read. A state that cannot be
// written costs only times.
export const failedSources = async (files: Files, home: string, store: string, run: Omit<AskingRun, 'pending'>): Promise<FailedState | undefined> => {
  const before = await failedStateAt(files, home);
  const asking = { ...run, pending: await textAt(files, `${home}/pending-run.json`) };
  const open = before === undefined ? undefined : withoutReadGap(before, asking);
  const current = await currentState(files, store, open, run.cursor);
  if (current === undefined) return undefined;
  const state = shownGap(current, asking);
  await writeState(files, home, state, before);
  return state;
};

// After the close of a run whose digest named a gap of the chats: the run read it.
export const closeChatGap = async (files: Files, home: string, startedAt: string): Promise<void> => {
  const before = await failedStateAt(files, home);
  if (before !== undefined) await writeState(files, home, closedGap(before, startedAt), before);
};

// After the plan is written: it names each source of `state`, and no other one.
export const keepTold = async (files: Files, home: string, state: FailedState | undefined, now: Date): Promise<void> => {
  if (state === undefined) return;
  const told = toldState(state, now.toISOString());
  await files.writeText(statePath(home), failedStateText(told));
};
