import type { AcceptedSize } from '../domain/accepted-sizes.ts';
import { acceptedText, acceptSizes, isTooLarge, notAccepted, parseAccepted } from '../domain/accepted-sizes.ts';
import type { OverLimit } from '../domain/memory-limits.ts';
import type { Result } from '../domain/result.ts';
import { err } from '../domain/result.ts';
import { overLimitIn } from './memory-sizes.ts';
import type { Clock } from './ports/clock.ts';
import type { Files } from './ports/files.ts';
import type { StepError } from './ports/step-error.ts';
import { writeFiles } from './write-files.ts';

type Places = { readonly home: string; readonly memoryFolder: string; readonly pluginsFolder: string };

const fileIn = (home: string): string => `${home}/accepted-sizes.json`;

const acceptedIn = async (files: Files, home: string): Promise<ReadonlyArray<AcceptedSize>> => {
  const text = await files.readText(fileIn(home));
  return text.ok ? parseAccepted(text.value) : [];
};

// The names of the list that no yes covers: the bytes of the whole file count, also when its limit is in lines. The total
// `plugins` is no file, so nothing is read for it.
const PLUGIN = 'plugins/';
const largeAmong = async (files: Files, { memoryFolder, pluginsFolder }: Places, over: ReadonlyArray<OverLimit>): Promise<ReadonlySet<string>> => {
  const names = [...new Set(over.map(({ file }) => file))];
  const read = await Promise.all(
    names.map(async (name) => ({ name, text: await files.readText(name.startsWith(PLUGIN) ? `${pluginsFolder}/${name.slice(PLUGIN.length)}` : `${memoryFolder}/${name}`) }))
  );
  return new Set(read.filter(({ text }) => text.ok && isTooLarge(text.value)).map(({ name }) => name));
};

// The files over their limits, without the ones that the owner keeps as they are.
export const openSizesIn = async (files: Files, places: Places): Promise<ReadonlyArray<OverLimit>> => {
  const over = await overLimitIn(files, places.memoryFolder, places.pluginsFolder);
  return notAccepted(over, await acceptedIn(files, places.home), await largeAmong(files, places, over));
};

// `check --accept <file>`: writes the owner's yes to the size that each file has now.
export const createAcceptSizes =
  ({ files, clock, ...places }: Places & { readonly files: Files; readonly clock: Clock }) =>
  async (names: ReadonlyArray<string>): Promise<Result<undefined, StepError>> => {
    const over = await overLimitIn(files, places.memoryFolder, places.pluginsFolder);
    const large = await largeAmong(files, places, over);
    const accepted = acceptSizes(names, over, await acceptedIn(files, places.home), { large, at: clock.now().toISOString() });
    if (!accepted.ok) return err({ step: 'acceptSizes', cause: 'not-possible', message: accepted.error });
    return writeFiles(files, 'acceptSizes', [[fileIn(places.home), acceptedText(accepted.value)]]);
  };
