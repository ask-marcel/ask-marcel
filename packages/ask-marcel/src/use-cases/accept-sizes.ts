import type { AcceptedSize } from '../domain/accepted-sizes.ts';
import { acceptedText, acceptSizes, parseAccepted } from '../domain/accepted-sizes.ts';
import type { Result } from '../domain/result.ts';
import { err } from '../domain/result.ts';
import { overLimitIn } from './memory-sizes.ts';
import type { Clock } from './ports/clock.ts';
import type { Files } from './ports/files.ts';
import type { StepError } from './ports/step-error.ts';
import { writeFiles } from './write-files.ts';

type Places = { readonly home: string; readonly memoryFolder: string; readonly pluginsFolder: string };

const fileIn = (home: string): string => `${home}/accepted-sizes.json`;

export const acceptedIn = async (files: Files, home: string): Promise<ReadonlyArray<AcceptedSize>> => {
  const text = await files.readText(fileIn(home));
  return parseAccepted(text.ok ? text.value : '');
};

// `check --accept <file>`: writes the owner's yes to the size that each file has now.
export const createAcceptSizes =
  ({ files, clock, home, memoryFolder, pluginsFolder }: Places & { readonly files: Files; readonly clock: Clock }) =>
  async (names: ReadonlyArray<string>): Promise<Result<undefined, StepError>> => {
    const over = await overLimitIn(files, memoryFolder, pluginsFolder);
    const accepted = acceptSizes(names, over, await acceptedIn(files, home), clock.now().toISOString());
    if (!accepted.ok) return err({ step: 'acceptSizes', cause: 'not-possible', message: accepted.error });
    return writeFiles(files, 'acceptSizes', [[fileIn(home), acceptedText(accepted.value)]]);
  };
