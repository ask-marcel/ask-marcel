import type { Plugin } from '../domain/plugin.ts';
import type { Result } from '../domain/result.ts';
import { ok } from '../domain/result.ts';
import type { Clock } from './ports/clock.ts';
import type { Files } from './ports/files.ts';
import type { Logger } from './ports/logger.ts';
import type { StepError } from './ports/step-error.ts';
import { sweep } from './tidy-files.ts';
import type { MovedRows, UnreadRow } from './tidy-memory.ts';
import { tidyMemory } from './tidy-memory.ts';
import type { ExpiredRows } from './tidy-learn.ts';
import { tidyLearn } from './tidy-learn.ts';
import { trimWriteLog } from './tidy-log.ts';

export type TidySummary = {
  // The paths that tidy deleted, from the `.auto-chef` folder.
  readonly deleted: ReadonlyArray<string>;
  readonly moved: ReadonlyArray<MovedRows>;
  readonly unreadRows: ReadonlyArray<UnreadRow>;
  // The archive months older than 12 months. tidy deletes them only with the owner's yes.
  readonly expiredArchives: ReadonlyArray<string>;
  // The rows that tidy deleted with no archive (the candidates of the learn loop).
  readonly expiredRows: ReadonlyArray<ExpiredRows>;
};

export type TidyDeps = { readonly files: Files; readonly clock: Clock; readonly logger: Logger; readonly home: string };
export type TidyOptions = { readonly deleteArchives: boolean };
export type Tidy = (plugins: ReadonlyArray<Plugin>, options: TidyOptions) => Promise<Result<TidySummary, StepError>>;

export const createTidy =
  (deps: TidyDeps): Tidy =>
  async (plugins, options) => {
    const now = deps.clock.now();
    const memory = await tidyMemory(deps.files, deps.home, now);
    if (!memory.ok) return memory;
    const learn = await tidyLearn(deps.files, deps.home, now);
    if (!learn.ok) return learn;
    const log = await trimWriteLog(deps.files, deps.home);
    if (!log.ok) return log;
    const swept = await sweep(deps, plugins, options, learn.value.snapshots, now);
    if (!swept.ok) return swept;
    const unreadRows = [...memory.value.unreadRows, ...learn.value.unreadRows];
    deps.logger.info('workspace.tidied', { deleted: swept.value.deleted.length, moved: memory.value.moved.length, unreadRows: unreadRows.length });
    return ok({
      deleted: swept.value.deleted,
      moved: memory.value.moved,
      unreadRows,
      expiredArchives: swept.value.expiredArchives,
      expiredRows: [...learn.value.expiredRows, ...log.value],
    });
  };
