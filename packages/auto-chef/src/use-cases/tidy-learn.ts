import { isOlderThan } from '../domain/calendar-day.ts';
import { isExpiredRun } from '../domain/expiry.ts';
import type { MemoryRule } from '../domain/memory-tidy.ts';
import { planMemory, tableOf } from '../domain/memory-tidy.ts';
import type { Result } from '../domain/result.ts';
import { err, ok } from '../domain/result.ts';
import { jsonFieldsOf } from '../domain/utilities/json-fields.ts';
import type { Files } from './ports/files.ts';
import type { StepError } from './ports/step-error.ts';
import type { UnreadRow } from './tidy-memory.ts';

export type ExpiredRows = { readonly file: string; readonly rows: number };
export type LearnTidied = { readonly snapshots: ReadonlyArray<string>; readonly expiredRows: ReadonlyArray<ExpiredRows>; readonly unreadRows: ReadonlyArray<UnreadRow> };

const SNAPSHOTS = 'learn/snapshots';
const CANDIDATES = 'learn/candidates.md';
// A draft snapshot stays 14 days after `diff` closed it (sent or deleted). A candidate stays 30 days after it was last
// seen, with no archive: a pattern that comes back each 3 weeks must reach its third time. A table of an older version
// has one column `Date`.
const SNAPSHOT_DAYS = 14;
const FOLDER_DAYS = 60;
const LAST_SEEN = 'Last seen';
const candidateRuleOf = (text: string): MemoryRule => ({ column: tableOf(text)?.columns.includes(LAST_SEEN) === true ? LAST_SEEN : 'Date', closed: false, days: 30 });
const DRAFT_FILE = /^[\da-f]+\.json$/;

const fail = (error: { readonly kind: string; readonly message: string }): Result<never, StepError> => err({ step: 'tidyLearn', cause: error.kind, message: error.message });

const isClosed = async (files: Files, path: string, now: Date): Promise<boolean> => {
  const text = await files.readText(path);
  return isOlderThan(String(jsonFieldsOf(text.ok ? text.value : '').closedAt), now, SNAPSHOT_DAYS);
};

const closedIn = async (files: Files, home: string, folder: string, now: Date): Promise<ReadonlyArray<string>> => {
  const names = await files.listFileNames(`${home}/${folder}`);
  const drafts = (names.ok ? names.value : []).filter((name) => DRAFT_FILE.test(name)).map((name) => `${folder}/${name}`);
  const closed = await Promise.all(drafts.map(async (path) => ({ path, closed: await isClosed(files, `${home}/${path}`, now) })));
  return closed.flatMap((draft) => (draft.closed ? draft.path : []));
};

const closedSnapshots = async (files: Files, home: string, now: Date): Promise<Result<ReadonlyArray<string>, StepError>> => {
  const entries = await files.listEntries(`${home}/${SNAPSHOTS}`);
  if (!entries.ok) return entries.error.kind === 'not-found' ? ok([]) : fail(entries.error);
  // A snapshot folder older than 60 days goes with all its files, closed or not. A file in this folder has no draft files.
  const old = entries.value.filter((entry) => isExpiredRun(entry.name, now, FOLDER_DAYS)).map((entry) => `${SNAPSHOTS}/${entry.name}`);
  const folders = entries.value.map((entry) => `${SNAPSHOTS}/${entry.name}`).filter((folder) => !old.includes(folder));
  const closed = await Promise.all(folders.map(async (folder) => closedIn(files, home, folder, now)));
  return ok([...old, ...closed.flat()]);
};

const expireCandidates = async (files: Files, home: string, now: Date): Promise<Result<Omit<LearnTidied, 'snapshots'>, StepError>> => {
  const text = await files.readText(`${home}/${CANDIDATES}`);
  if (!text.ok) return text.error.kind === 'not-found' ? ok({ expiredRows: [], unreadRows: [] }) : fail(text.error);
  const plan = planMemory(candidateRuleOf(text.value), text.value, now);
  const unreadRows = plan.unread.map((row) => ({ file: CANDIDATES, row }));
  if (plan.moves.length === 0) return ok({ expiredRows: [], unreadRows });
  const written = await files.writeText(`${home}/${CANDIDATES}`, plan.kept);
  return written.ok ? ok({ expiredRows: [{ file: CANDIDATES, rows: plan.moves.length }], unreadRows }) : fail(written.error);
};

// The learn loop data: the candidates that expired go (no archive), and the closed draft snapshots are listed for deletion.
export const tidyLearn = async (files: Files, home: string, now: Date): Promise<Result<LearnTidied, StepError>> => {
  const candidates = await expireCandidates(files, home, now);
  if (!candidates.ok) return candidates;
  const snapshots = await closedSnapshots(files, home, now);
  return snapshots.ok ? ok({ snapshots: snapshots.value, ...candidates.value }) : snapshots;
};
