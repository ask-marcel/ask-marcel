import path from 'node:path';
import type { Release } from '../domain/release-name.ts';
import { releaseOf } from '../domain/release-name.ts';
import type { Result } from '../domain/result.ts';
import { err } from '../domain/result.ts';
import { createSystemClock } from '../infra/clock-system.ts';
import { createBunFiles } from '../infra/files-bun.ts';
import { createBunFolderMove } from '../infra/folder-move-bun.ts';
import { createReleaseFeed } from '../infra/release-feed-fetch.ts';
import { createAlone } from '../use-cases/alone.ts';
import type { PathsDeps } from '../use-cases/paths.ts';
import type { Processes } from '../use-cases/ports/processes.ts';
import type { StepError } from '../use-cases/ports/step-error.ts';
import type { UpdateAnswer, UpdateLine, UpdateNotice, UpdateQuestion } from '../use-cases/update-notice.ts';
import { createUpdateNotice } from '../use-cases/update-notice.ts';
import type { UpdateAct } from './options.ts';

type Environment = Readonly<Record<string, string | undefined>>;

// The folder of this user on this computer that get-tools uses too. It is not the folder of the sign-in. Undefined: not known.
export const userFolderOf = (platform: string, environment: Environment): string | undefined => {
  const base = platform === 'win32' ? environment['LOCALAPPDATA'] : environment['HOME'];
  if (base === undefined || base === '') return undefined;
  return `${base.replaceAll('\\', '/')}/${platform === 'win32' ? '' : '.local/share/'}ask-marcel`;
};

// Only the program of the package asks GitHub, never the source code: a developer has git, and a test must not call anybody.
// `ASKMARCEL_UPDATE_CHECK=off` is for a computer where nothing may ask, for example by a rule of the company.
export const mayAskOf = (isPackage: boolean, environment: Environment): boolean => isPackage && environment['ASKMARCEL_UPDATE_CHECK'] !== 'off';

const act = async (notice: UpdateNotice, wanted: UpdateAct): Promise<Result<UpdateAnswer, StepError>> => {
  if (wanted.kind === 'skip') return notice.skip(wanted.release);
  if (wanted.kind === 'later') return notice.later(wanted.release);
  if (wanted.kind === 'on' || wanted.kind === 'off') return notice.turn(wanted.kind);
  if (wanted.kind === 'now') return notice.now();
  return wanted.kind === 'check' ? notice.check() : notice.tell();
};

export type UpdatesOptions = {
  readonly processes: Processes;
  readonly self: ReadonlyArray<string>;
  readonly isPackage: boolean;
  readonly release: string;
  // The package is the zip for Bun: its next version is a zip for Bun too.
  readonly isBun?: boolean;
};
export type Updates = NonNullable<PathsDeps['updates']> & {
  readonly run: (wanted: UpdateAct) => Promise<Result<UpdateAnswer, StepError>>;
  readonly line: () => Promise<UpdateLine>;
  readonly ask: () => Promise<UpdateQuestion>;
};

// The end of a run waits two seconds at most for another start, and not the twenty seconds of an answer of the owner.
const RUN_TRIES = 2;

export const updatesFor = ({ processes, self, isPackage, release, isBun = false }: UpdatesOptions): Updates => {
  const folder = userFolderOf(process.platform, process.env);
  if (folder === undefined) {
    const message = 'this computer names no folder for the user, so Ask Marcel cannot keep the answer';
    return {
      look: async () => ({ notice: null, isDue: false }),
      start: () => {},
      run: async () => err({ step: 'update', cause: 'no-folder', message }),
      line: async () => ({ line: null }),
      ask: async () => ({ question: null }),
    };
  }
  const files = createBunFiles();
  const clock = createSystemClock();
  const lock = { files, folders: createBunFolderMove(), processes, clock, pid: process.pid, home: folder, name: 'update', step: 'update' };
  const deps = {
    files,
    clock,
    alone: createAlone(lock),
    feed: createReleaseFeed(),
    stateFile: `${folder}/update.json`,
    installed: releaseOf(release) as Release,
    computer: { platform: process.platform, arch: process.arch, isBun },
    mayAsk: mayAskOf(isPackage, process.env),
  };
  const notice = createUpdateNotice(deps);
  const inRun = createUpdateNotice({ ...deps, alone: createAlone({ ...lock, tries: RUN_TRIES }) });
  // Not from the folder of the skill or of the work: Windows does not let anybody move or replace a folder that a program runs in.
  const start = (): void => {
    processes.start([...self, 'update', '--check'], { cwd: path.parse(folder).root });
  };
  return { look: notice.look, start, run: async (wanted) => act(notice, wanted), line: inRun.line, ask: inRun.ask };
};
