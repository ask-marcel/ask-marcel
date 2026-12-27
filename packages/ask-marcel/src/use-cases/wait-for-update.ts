import { isAtWork } from './alone.ts';
import { BACKGROUND } from './background.ts';
import type { Collect } from './collect.ts';
import type { HolderDeps } from './lock-holder.ts';
import type { Files } from './ports/files.ts';
import type { FolderMove } from './ports/folder-move.ts';
import type { Logger } from './ports/logger.ts';
import { readBusySync } from './store-busy.ts';

export type WaitDeps = HolderDeps & {
  readonly files: Files;
  readonly folders: Pick<FolderMove, 'wait'>;
  readonly logger: Logger;
  readonly home: string;
  readonly store: string;
  readonly marker: string;
};

const STEP_MS = 2000;
// An update takes some minutes. After this time, the plan uses the copy as it is, as with a busy store.
const LIMIT_MS = 900_000;

// Does an update of the copy run that ends soon? The first copy (`store-setup`) can take hours, so nobody waits for that one.
const isUpdating = async (deps: WaitDeps): Promise<boolean> => {
  if (await isAtWork({ ...deps, name: BACKGROUND })) return true;
  const { read, held } = await readBusySync(deps, deps.clock.now());
  return held !== undefined && read?.sync.end !== null;
};

// The collect of a plan waits for a running update and never stops it: a stop can let the owner hear a thing two times. After it,
// the small fetch is enough.
export const createWaitingCollect =
  (deps: WaitDeps, collect: Collect): Collect =>
  async (plugins) => {
    const started = deps.clock.now().getTime();
    // The clock of the computer can be set back while it waits, so the waits count too.
    const isOver = (waited: number): boolean => Math.max(waited, deps.clock.now().getTime() - started) >= LIMIT_MS;
    let waited = 0;
    while (!isOver(waited) && (await isUpdating(deps))) {
      await deps.folders.wait(STEP_MS);
      waited += STEP_MS;
    }
    if (waited > 0) deps.logger.info('collect.waited', { ms: waited });
    return collect(plugins);
  };
