import type { AskingRun, FailedState } from '../domain/failed-source.ts';
import {
  closedGap,
  failedRowsIn,
  failedStateText,
  givenUpKeysIn,
  isNewlyFailed,
  isNoChatRead,
  nextState,
  parseFailedState,
  shownGap,
  toldState,
  withEarlierFailures,
  withoutGivenUp,
  withoutReadGap,
  withoutSilent,
} from '../domain/failed-source.ts';
import { readProblemFile } from '../domain/problem-file.ts';
import { chatIdsIn, readChatsIn } from '../domain/read-chat.ts';
import { isInFirstCopy } from '../domain/first-copy.ts';
import { isTime } from '../domain/run-state.ts';
import { jsonFieldsOf } from '../domain/utilities/json-fields.ts';
import { chosenSources } from './first-copy.ts';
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

const stampOf = (at: string): string => at.replaceAll(':', '-');

// The last full update that got to its end (`at`, ask-marcel-office-sync `docs/change-file.md`) and the text of its problem file.
// An update that stopped does not change it, and neither does a copy of some sources. An update with no problem writes no
// problem file, so its text is empty. Nothing when the program cannot tell: no such update, a problem file that cannot be
// read, or one that the update could not write, as in a full disk (`problems`).
export const lastUpdateOf = async (files: Files, store: string): Promise<{ readonly at: string; readonly text: string } | undefined> => {
  const { at, problems } = jsonFieldsOf(await textAt(files, `${store}/.last-update.json`));
  if (problems === 'unwritten' || !isTime(at)) return undefined;
  const time = new Date(at).toISOString();
  const text = await files.readText(`${store}/_runs/${stampOf(time)}/problems.jsonl`);
  if (!text.ok && text.error.kind !== 'not-found') return undefined;
  return { at: time, text: text.ok ? text.value : '' };
};

type GivenUp = { readonly key: string; readonly run: string };

// The chats, by their ids, that each of these runs read and wrote a row of.
const readsIn = async (files: Files, folder: string, runs: ReadonlyArray<string>): Promise<ReadonlyArray<{ readonly id: string; readonly run: string }>> => {
  const reads = await Array.fromAsync(runs, async (run) => {
    const ids = readChatsIn(await textAt(files, `${folder}/${run}/changes.jsonl`));
    return ids.map((id) => ({ id, run }));
  });
  return reads.flat();
};

// The parts that an update gave up and that no later update read. The change files have the id of a chat and an old problem
// file has its name, so each chat with the name must have a later row. When the program cannot tell, the part stays.
const stillGivenUp = async (files: Files, store: string, givenUp: ReadonlyArray<GivenUp>, runs: ReadonlyArray<string>): Promise<ReadonlyArray<string>> => {
  if (givenUp.length === 0) return [];
  const chats = chatIdsIn(await textAt(files, `${store}/Chats/.sync-state.json`));
  const reads = await readsIn(files, `${store}/_runs`, runs);
  const isReadAfter = ({ key, run }: GivenUp): boolean => {
    const named = chats.filter((chat) => chat.key === key);
    return named.length > 0 && named.every(({ id }) => reads.some((read) => read.id === id && read.run > run));
  };
  return givenUp.filter((one) => !isReadAfter(one)).map(({ key }) => key);
};

// What the updates gave up from the one that started at `after`, from each problem file that the store still has. They are
// read one after the other: a store can have hundreds of them.
const givenUpAfter = async (files: Files, store: string, after: string): Promise<ReadonlyArray<string>> => {
  const listed = await files.listEntries(`${store}/_runs`);
  const names = listed.ok ? listed.value.map(({ name }) => name) : [];
  const runs = names.filter((name) => name >= stampOf(after));
  const found = await Array.fromAsync(runs, async (run) => {
    const keys = givenUpKeysIn(await textAt(files, `${store}/_runs/${run}/problems.jsonl`));
    return keys.map((key): GivenUp => ({ key, run }));
  });
  return stillGivenUp(files, store, found.flat(), runs);
};

type Update = { readonly at: string; readonly text: string; readonly cursor: string };

// `text`: the problem file of the update that started at `at`.
const stateAfter = async (files: Files, store: string, before: FailedState | undefined, { at, text, cursor }: Update): Promise<FailedState> => {
  // The plan names a source of the first copy that is not there yet by itself (`first-copy-view.ts`).
  const chosen = await chosenSources({ files, store });
  const rows = failedRowsIn(text).filter((row) => !isInFirstCopy(chosen, row));
  // The state files of the store can be big: read them only when a source fails or failed.
  const isNeeded = rows.length + (before?.sources.length ?? 0) > 0 || before?.chatGap?.waiting === true;
  const kept = isNeeded ? await syncedSources(files, store) : [];
  const { whole } = readProblemFile('', text);
  const told = withoutSilent(withoutGivenUp(before, text), whole, kept, rows);
  const state = nextState(told, { at, cursor, found: rows, kept, isNoChat: isNoChatRead(whole, kept, rows) });
  // What was given up before an update that this version judged has worked since then: that update asked for it again.
  if (!isNewlyFailed(state)) return state;
  const after = before?.asksAgain === true ? before.at : '';
  return withEarlierFailures(state, await givenUpAfter(files, store, after));
};

// The state after the last full update. When the program cannot tell, the state stays as it was.
const currentState = async (files: Files, store: string, before: FailedState | undefined, cursor: string): Promise<FailedState | undefined> => {
  const last = await lastUpdateOf(files, store);
  return last === undefined || last.at === before?.at ? before : stateAfter(files, store, before, { ...last, cursor });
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
