import type { ProcessMark } from '../domain/process-start.ts';
import { isOtherProcess, markIn } from '../domain/process-start.ts';
import type { Clock } from './ports/clock.ts';
import type { Processes } from './ports/processes.ts';

// Which start has a lock, and does it still work? For the locks of a workspace that can be on a folder of two computers.

export type HolderDeps = { readonly processes: Processes; readonly clock: Clock; readonly pid: number };
export type LockFields = Readonly<Record<string, unknown>>;

// The clock of another computer can be some hours ahead. A time that is further away is wrong, and must not hold the lock.
const AHEAD_MS = 86_400_000;

export const isRecent = (deps: Pick<HolderDeps, 'clock'>, at: unknown, limitMs: number): boolean => {
  const age = deps.clock.now().getTime() - Date.parse(String(at));
  return age < limitMs && age > -AHEAD_MS;
};

// What a lock says about this start. The place is there also when the system does not tell the start of the process.
export const ownFields = async (deps: HolderDeps): Promise<LockFields> => {
  const mark = { where: await deps.processes.placeHere?.(), ...(await deps.processes.startOf?.(deps.pid)) };
  return { pid: deps.pid, at: deps.clock.now().toISOString(), ...mark };
};

// Does the start with these fields still work? A process id counts in its own place only, and after a restart another program
// can have it. Where the place or the start of the process cannot be compared, `isFresh` tells: the last sign of life.
export const isHolding = async (deps: HolderDeps, fields: LockFields, isFresh: () => Promise<boolean>): Promise<boolean> => {
  const pid = Number(fields['pid']);
  const kept = markIn(fields);
  if (fields['where'] !== (await deps.processes.placeHere?.())) return isFresh();
  if (!deps.processes.isRunning(pid)) return false;
  const now: ProcessMark | undefined = kept === undefined ? undefined : await deps.processes.startOf?.(pid);
  return now === undefined ? isFresh() : !isOtherProcess(kept, now);
};
