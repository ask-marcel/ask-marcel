import type { FailedState } from '../domain/failed-source.ts';
import { failedRowsIn, failedStateText, nextState, parseFailedState, toldState } from '../domain/failed-source.ts';
import { isTime } from '../domain/run-state.ts';
import { jsonFieldsOf } from '../domain/utilities/json-fields.ts';
import type { Files } from './ports/files.ts';

const statePath = (home: string): string => `${home}/failed-sources.json`;

const stateAt = async (files: Files, home: string): Promise<FailedState | undefined> => {
  const text = await files.readText(statePath(home));
  return text.ok ? parseFailedState(text.value) : undefined;
};

// The start of the last full update that got to its end (`at`, ask-marcel-office-sync `docs/change-file.md`). An update that
// stopped does not change it, and neither does a copy of some sources.
const lastUpdate = async (files: Files, store: string): Promise<string | undefined> => {
  const text = await files.readText(`${store}/.last-update.json`);
  const { at } = jsonFieldsOf(text.ok ? text.value : '');
  return isTime(at) ? new Date(at).toISOString() : undefined;
};

// The state after the last full update. An update with no problem writes no problem file, so with none each source works.
// When the program cannot tell, the state stays as it was.
const currentState = async (files: Files, store: string, before: FailedState | undefined): Promise<FailedState | undefined> => {
  const at = await lastUpdate(files, store);
  if (at === undefined || at === before?.at) return before;
  const problems = await files.readText(`${store}/_runs/${at.replaceAll(':', '-')}/problems.jsonl`);
  if (!problems.ok && problems.error.kind !== 'not-found') return before;
  return nextState(before, at, problems.ok ? failedRowsIn(problems.value) : []);
};

// The sources of the store that fail as a whole, or nothing when no full update ran yet. A state that cannot be written
// costs only the time since when.
export const failedSources = async (files: Files, home: string, store: string): Promise<FailedState | undefined> => {
  const before = await stateAt(files, home);
  const state = await currentState(files, store, before);
  if (state !== undefined && state !== before) await files.writeText(statePath(home), failedStateText(state));
  return state;
};

// After the plan is written: it names each source of `state`, and no other one.
export const keepTold = async (files: Files, home: string, state: FailedState | undefined, now: Date): Promise<void> => {
  if (state === undefined) return;
  const told = toldState(state, now.toISOString());
  await files.writeText(statePath(home), failedStateText(told));
};
