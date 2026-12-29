// The zip for people who have Bun holds no program of ours: Bun runs the files in `bin/`. This is what must be right before
// one of our files runs, and the sentence for a person when it is not.

// The files in `bin/` that keep Bun away from the settings in the folder where a person starts Ask Marcel. With no such
// options, Bun runs code that a `bunfig.toml` or a `tsconfig.json` of that folder names, before our first line.
export const BUN_CONFIG = 'bunfig.toml';
export const BUN_TSCONFIG = 'tsconfig.json';
export const BUN_START = 'ask-marcel.js';
// The start file for Linux and Mac.
export const BUN_LAUNCHER = 'ask-marcel';

// The words that start Ask Marcel. Bun takes these two options only with a `=`.
export const bunCommand = (bun: string, fileOf: (name: string) => string): ReadonlyArray<string> => [
  bun,
  `--config=${fileOf(BUN_CONFIG)}`,
  `--tsconfig-override=${fileOf(BUN_TSCONFIG)}`,
  fileOf(BUN_START),
];

// `1.4.5`, and the same with more text after it: `1.5.0-canary.12`.
const numbersOf = (version: string): ReadonlyArray<number> =>
  version
    .split(/[^\d.]/, 1)
    .join('')
    .split('.')
    .map(Number);

export const isOldBun = (version: string, needed: string): boolean => {
  const [ours, wanted] = [numbersOf(version), numbersOf(needed)];
  const at = wanted.findIndex((value, index) => value !== ours[index]);
  const isMore = (ours[at] ?? 0) > (wanted[at] ?? 0);
  return at !== -1 && !isMore;
};

export type BunStart = {
  // Undefined: another program than Bun runs the file.
  readonly version: string | undefined;
  readonly needed: string;
  // Did Bun get our two settings files?
  readonly isGuarded: boolean;
  // The line that a person or an agent can copy.
  readonly line: string;
};

// Why Ask Marcel cannot start, or undefined.
export const bunProblem = ({ version, needed, isGuarded, line }: BunStart): string | undefined => {
  if (version === undefined) return `Ask Marcel did not start: these files need Bun ${needed} or newer (https://bun.sh), and another program ran them.`;
  if (isOldBun(version, needed))
    return `Ask Marcel did not start: it needs Bun ${needed} or newer, and this computer has Bun ${version}. Update Bun, for example with "bun upgrade", then try again.`;
  if (!isGuarded)
    return `Ask Marcel did not start: Bun must get the two settings files of Ask Marcel, so that it reads none from the folder where you start it. Always start it with this whole line, then the command: ${line}`;
  return undefined;
};
