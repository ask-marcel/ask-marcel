import type { Result } from './result.ts';
import { err, ok } from './result.ts';

// The `run` line of a script plugin as a command: split at runs of spaces (and tabs), with no shell. Double quotes
// keep one argument with its spaces: `"C:/My Tools/sync.exe" --name="Team A"` gives `C:/My Tools/sync.exe` and
// `--name=Team A`. `""` is an empty argument. A quote that is not closed is refused.
export const OPEN_QUOTE = 'run has a quote that is not closed';

type Split = { readonly args: ReadonlyArray<string>; readonly current: string | undefined; readonly quoted: boolean };

const step = (split: Split, char: string): Split => {
  if (char === '"') return { ...split, current: split.current ?? '', quoted: !split.quoted };
  if (!split.quoted && /\s/.test(char)) return split.current === undefined ? split : { ...split, args: [...split.args, split.current], current: undefined };
  return { ...split, current: (split.current ?? '') + char };
};

export const splitRun = (run: string): Result<ReadonlyArray<string>, { readonly message: string }> => {
  const start: Split = { args: [], current: undefined, quoted: false };
  const split = [...run].reduce((done, char) => step(done, char), start);
  if (split.quoted) return err({ message: OPEN_QUOTE });
  return ok(split.current === undefined ? split.args : [...split.args, split.current]);
};
