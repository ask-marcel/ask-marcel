import { NEW_HOME, OLD_HOME } from '../domain/old-names.ts';
import type { Result } from '../domain/result.ts';
import { ok } from '../domain/result.ts';
import { freeLock, takeLock } from './file-lock.ts';
import type { Clock } from './ports/clock.ts';
import type { Files } from './ports/files.ts';
import type { FolderMove } from './ports/folder-move.ts';
import type { Processes } from './ports/processes.ts';
import type { StepError } from './ports/step-error.ts';
import { stopMove } from './stop-move.ts';

export type LockDeps = {
  readonly files: Files;
  readonly folders: FolderMove;
  readonly processes: Processes;
  readonly clock: Clock;
  readonly workspace: string;
  readonly pid: number;
};

const TRIES = 20;
const LIMIT_MS = 600_000;

export const lockPath = (workspace: string): string => `${workspace}/${NEW_HOME}-move.lock`;

// The process that a text names, while it runs and while the text is young: a process id can name another program after a
// restart.
export const holderOf = (deps: Pick<LockDeps, 'processes' | 'clock'>, fields: Readonly<Record<string, unknown>>, limitMs: number): number | undefined => {
  const { pid, at } = fields;
  if (typeof pid !== 'number' || !deps.processes.isRunning(pid)) return undefined;
  return deps.clock.now().getTime() - Date.parse(String(at)) < limitMs ? pid : undefined;
};

// One start at a time. The answer is the text of the lock, for its end.
export const lockMove = async (deps: LockDeps): Promise<Result<string, StepError>> => {
  const path = lockPath(deps.workspace);
  const text = JSON.stringify({ pid: deps.pid, at: deps.clock.now().toISOString() });
  const taken = await takeLock(deps, { path, text, tries: TRIES, isPatient: true, isHeld: async (fields) => holderOf(deps, fields, LIMIT_MS) !== undefined });
  if (taken.ok) return ok(text);
  if (taken.error.kind !== 'busy') return stopMove(taken.error.kind, taken.error.message);
  return stopMove('busy', `another start gives ${OLD_HOME} its new name now (${path}). Start the same command again in ten minutes.`);
};

export const unlockMove = async (deps: LockDeps, own: string): Promise<void> => freeLock(deps, { path: lockPath(deps.workspace), text: own });
