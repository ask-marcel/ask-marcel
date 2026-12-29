import path from 'node:path';
import { BUN_CONFIG, BUN_LAUNCHER, BUN_TSCONFIG, bunCommand, bunProblem } from '../domain/bun-start.ts';
import { programCallOf } from '../domain/tool-call.ts';
import { isSameFile } from '../infra/same-file.ts';

// The start of the package for Bun: `bin/ask-marcel.js` calls this before any other code of ours is loaded. The start file is
// made by scripts/package/bun-zip.ts.

// What the rest of the program knows of this form, in `globalThis.askMarcelBun`. The compiled program has none.
export type BunForm = {
  // The folder with the start file.
  readonly folder: string;
  // The words that start Ask Marcel again, with the full path of Bun.
  readonly command: ReadonlyArray<string>;
  // The same for a person: on Linux and Mac, the start file finds Bun.
  readonly person: ReadonlyArray<string>;
};

export type BunRuntime = {
  readonly version: string | undefined;
  readonly execPath: string;
  // The options that Bun got (`process.execArgv`).
  readonly options: ReadonlyArray<string>;
  readonly platform: NodeJS.Platform;
  // The `bun` on the PATH.
  readonly onPath: string | undefined;
};

export type BunStarted = { readonly form: BunForm } | { readonly problem: string };

// Homebrew and others keep each version of Bun in a folder of its own, with a link on the PATH that stays. The job of the
// background update must start the link: the folder of the version goes away with the next version.
const lastingBun = ({ execPath, onPath }: BunRuntime): string => (onPath !== undefined && path.isAbsolute(onPath) && isSameFile(onPath, execPath) ? onPath : execPath);

// The PATH without the entries that depend on the folder where a person starts Ask Marcel: a job must keep no link of that folder.
export const wholePlaces = (places = ''): string =>
  places
    .split(path.delimiter)
    .filter((place) => path.isAbsolute(place))
    .join(path.delimiter);

const isGuarded = (options: ReadonlyArray<string>, folder: string): boolean =>
  Object.entries({ '--config=': BUN_CONFIG, '--tsconfig-override=': BUN_TSCONFIG }).every(([option, file]) => {
    // Of two options with one name, Bun takes the last one.
    const given = options.findLast((word) => word.startsWith(option))?.slice(option.length);
    return given !== undefined && isSameFile(given, path.join(folder, file));
  });

export const startBun = (runtime: BunRuntime, folder: string, needed: string): BunStarted => {
  const command = bunCommand(lastingBun(runtime), (name) => path.join(folder, name));
  const person = runtime.platform === 'win32' ? command : [path.join(folder, BUN_LAUNCHER)];
  const [program = '', ...words] = person;
  const line = programCallOf({ program, words, platform: runtime.platform });
  const problem = bunProblem({ version: runtime.version, needed, isGuarded: isGuarded(runtime.options, folder), line });
  return problem === undefined ? { form: { folder, command, person } } : { problem };
};

// The form that runs now, or undefined in the compiled program and under `bun run src/main.ts`.
export const bunFormNow = (): BunForm | undefined => (globalThis as { readonly askMarcelBun?: BunForm }).askMarcelBun;
