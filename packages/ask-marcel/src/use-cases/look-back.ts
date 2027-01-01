import type { LookBack } from '../domain/look-back.ts';
import { lookBackOf, withLookBack } from '../domain/look-back.ts';
import type { Files } from './ports/files.ts';

export const lookBackPath = (home: string): string => `${home}/look-back.json`;

// A mark that the disk does not give counts as a mark that is there.
const markAt = async (files: Files, home: string): Promise<LookBack | undefined> => {
  const text = await files.readText(lookBackPath(home));
  if (text.ok) return lookBackOf(text.value);
  return text.error.kind === 'not-found' ? undefined : lookBackOf('');
};

type LookBackNews = { readonly isTold: boolean; readonly inDigest: (digest: string) => string };

// For `changes`: must the run look at the older mail again?
export const lookBackNews = async (files: Files, home: string): Promise<LookBackNews> => {
  const mark = await markAt(files, home);
  return mark === undefined ? { isTold: false, inDigest: (digest) => digest } : { isTold: true, inDigest: (digest) => withLookBack(digest, mark) };
};

// After the close of a run with a plan, which began after the loss: it did the look. `plan` writes its mark as its last file, so a `plan`
// that stopped half-way does not count.
export const closeLookBack = async (files: Files, home: string, run: { readonly startedAt: string; readonly folder: string }): Promise<void> => {
  const mark = await markAt(files, home);
  if (mark === undefined || Date.parse(run.startedAt) < Date.parse(mark.at)) return;
  const plan = await files.readText(`${run.folder}/plan-made.json`);
  if (plan.ok) await files.remove(lookBackPath(home));
};
