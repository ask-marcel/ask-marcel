import type { BackupFile } from '../domain/backup-file.ts';
import type { Result } from '../domain/result.ts';
import { ok } from '../domain/result.ts';
import type { BackupDeps } from './backup.ts';
import type { StepError } from './ports/step-error.ts';
import { stopRestore } from './restore-swap.ts';

// The files of a zip on their way into the work folder: each one is new, is read again, and takes the place of no other one.

type FilesDeps = Pick<BackupDeps, 'plain' | 'files' | 'folders' | 'clock' | 'workspace' | 'home'>;

export const NOTHING_CHANGED = 'Nothing is changed';
export const TURNS = Array.from({ length: 100 }, (_, at) => (at === 0 ? '' : `-${at + 1}`));

export const lay = async ({ plain }: FilesDeps, target: string, data: Uint8Array): Promise<Result<true, StepError>> => {
  const made = await plain.create(target, data);
  if (!made.ok) return stopRestore(made.error.kind, `cannot write ${target}: ${made.error.kind === 'disk-full' ? 'the disk is full' : made.error.message}. ${NOTHING_CHANGED}`);
  const back = await plain.read(target, data.length);
  return back.ok && Buffer.from(back.value).equals(data) ? ok(true) : stopRestore('not-the-same', `${target} is not right on the disk. ${NOTHING_CHANGED}`);
};

// The old week plan, beside the ones of earlier restores. It never takes the place of the plan of today.
export const layPlan = async (deps: FilesDeps, plan: BackupFile | undefined): Promise<Result<string | null, StepError>> => {
  if (plan === undefined) return ok(null);
  const start = `${deps.workspace}/backups/restored/${plan.path.slice(0, -'.md'.length)}`;
  for (const turn of TURNS) {
    const target = `${start}${turn}.md`;
    const laid = await lay(deps, target, plan.data);
    if (laid.ok) return ok(target);
    if (laid.error.cause !== 'taken') return laid;
    const there = await deps.plain.read(target, plan.data.length);
    if (there.ok && Buffer.from(there.value).equals(plan.data)) return ok(target);
  }
  return stopRestore('taken', `there are too many old plans in ${deps.workspace}/backups/restored. ${NOTHING_CHANGED}`);
};

// The folder of this restore, from the `.marcel` folder. Each restore has its own one.
export const freeBase = async ({ folders, home, clock }: FilesDeps): Promise<Result<string, StepError>> => {
  const base = `archive/restore-${clock.now().toISOString().slice(0, 19).replaceAll(':', '-')}`;
  for (const turn of TURNS) {
    const kind = await folders.kindOf(`${home}/${base}${turn}`);
    if (!kind.ok) return stopRestore(kind.error.kind, `${kind.error.message}. ${NOTHING_CHANGED}`);
    if (kind.value === 'none') return ok(`${base}${turn}`);
  }
  return stopRestore('taken', `each name for a folder is taken in ${home}/archive. ${NOTHING_CHANGED}`);
};

// All new files, ready beside the old ones. With one that fails, all of them go again.
export const layAll = async (deps: FilesDeps, base: string, coming: ReadonlyArray<BackupFile>): Promise<Result<true, StepError>> => {
  for (const { path, data } of coming) {
    const laid = await lay(deps, `${deps.home}/${base}/new/${path}`, data);
    if (laid.ok) continue;
    await deps.files.remove(`${deps.home}/${base}`);
    return laid;
  }
  return ok(true);
};
