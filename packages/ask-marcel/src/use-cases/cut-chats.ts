import { closedCutChats, cutChatsAfter, isInPlan, withCutChats } from '../domain/cut-chats.ts';
import type { Files } from './ports/files.ts';

const pathOf = (home: string): string => `${home}/cut-chats.json`;

const textAt = async (files: Files, path: string): Promise<string> => {
  const text = await files.readText(path);
  return text.ok ? text.value : '';
};

type CutNews = { readonly isTold: boolean; readonly inDigest: (digest: string) => string };

// For `changes`: must the run tell that Teams gave a cut list of the chats? The mark is on the disk before the digest.
export const cutChatsNews = async (files: Files, home: string, startedAt: string, isFound: boolean | undefined): Promise<CutNews> => {
  const before = await textAt(files, pathOf(home));
  const after = cutChatsAfter(before, isFound === true, { startedAt, pending: await textAt(files, `${home}/pending-run.json`) });
  if (after !== undefined && after !== before) await files.writeText(pathOf(home), after);
  return after === undefined ? { isTold: false, inDigest: (digest) => digest } : { isTold: true, inDigest: withCutChats };
};

export const hasCutChats = async (files: Files, home: string, startedAt: string): Promise<boolean> => isInPlan(await textAt(files, pathOf(home)), startedAt);

// After the close of a run: the owner heard it.
export const closeCutChats = async (files: Files, home: string, startedAt: string): Promise<void> => {
  const before = await textAt(files, pathOf(home));
  if (before !== '') await files.writeText(pathOf(home), closedCutChats(before, startedAt));
};
