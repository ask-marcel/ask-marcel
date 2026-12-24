import { STORE_LOCKS } from '../domain/old-names.ts';
import type { ProcessMark } from '../domain/process-start.ts';
import { isOtherProcess, markIn } from '../domain/process-start.ts';
import { isTime } from '../domain/run-state.ts';
import { jsonFieldsOf } from '../domain/utilities/json-fields.ts';
import type { AskedEnd } from './first-copy.ts';
import type { Files } from './ports/files.ts';
import type { Processes } from './ports/processes.ts';
import type { SyncAccess, SyncRead } from './store-sync.ts';
import { readStoreSync } from './store-sync.ts';

// The exit code of ask-marcel-office-sync when another process holds the store. Its own text names a lock file to delete:
// the owner never reads that.
export const HELD_EXIT = 4;
export const HELD_REASON = 'another copy of Microsoft 365 runs now. Ask Marcel tries again by itself.';
export const HELD_AGAIN = 'another copy of Microsoft 365 runs now. When it ended, run store-setup again.';

// What the sync tool heard of the sources that a run named. A program that did not start, or that another one kept out, heard nothing.
export const askedEndOf = (run: Awaited<ReturnType<Processes['run']>>, done: ReadonlySet<number>): AskedEnd => {
  if (!run.ok) return run.error.kind === 'not-started' ? 'refused' : 'taken';
  if (done.has(run.value.exitCode)) return 'done';
  return run.value.exitCode === HELD_EXIT ? 'refused' : 'taken';
};

// Is the lock from another computer or container? Its process id says nothing here. ask-marcel-office-sync looks for some
// minutes if that run works, and refuses or goes on (`README.md` there, "Run"). So nothing here waits for it: a run of a
// container that crashed would else hold the store for ever.
const isElsewhere = async (processes: Processes, mark: ProcessMark): Promise<boolean> => {
  const place = await processes.placeHere?.();
  return place !== undefined && place !== mark.where;
};

// Does the lock say nothing about the process that has its id here now? Windows and macOS ask a program of the system for the
// start, so only a lock that has one leads to the question.
const isLeft = async (processes: Processes, mark: ProcessMark | undefined, pid: number): Promise<boolean> => {
  if (mark === undefined) return false;
  return (await isElsewhere(processes, mark)) || isOtherProcess(mark, await processes.startOf?.(pid));
};

// The process that writes in the store now, and since when.
export type Holder = { readonly pid: number; readonly since: string };

// Each ask-marcel-office-sync writes its process id into a lock of the store. So a sync is seen that somebody started by hand, and one
// that goes on after its `store-setup` was stopped. A lock whose process is gone holds nothing: ask-marcel-office-sync takes it over.
// After a restart of the computer another program can have its id, and then the start of the process says so.
export const holderOfStore = async (access: { readonly files: Files; readonly processes: Processes }, store: string, now: Date): Promise<Holder | undefined> => {
  for (const name of STORE_LOCKS) {
    const text = await access.files.readText(`${store}/${name}`);
    const fields = jsonFieldsOf(text.ok ? text.value : '');
    const { pid, started } = fields;
    if (typeof pid !== 'number' || !access.processes.isRunning(pid)) continue;
    if (!(await isLeft(access.processes, markIn(fields), pid))) return { pid, since: isTime(started) ? started : now.toISOString() };
  }
  return undefined;
};

type BusyAccess = SyncAccess & { readonly store: string };

// The last sync of `store-setup` with its status. While the store is held, `held` says by which process.
export const readBusySync = async (access: BusyAccess, now: Date): Promise<{ readonly read: SyncRead | undefined; readonly held: Holder | undefined }> => {
  const read = await readStoreSync(access, now);
  if (read?.status === 'running') return { read, held: { pid: read.sync.pid, since: read.sync.startedAt } };
  return { read, held: await holderOfStore(access, access.store, now) };
};

export const busyNow = async (access: BusyAccess, now: Date): Promise<Holder | undefined> => {
  const { held } = await readBusySync(access, now);
  return held;
};
