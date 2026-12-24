import type { OldLists, Question, SetUpEnd } from '../domain/old-lists.ts';
import { afterSetUp, closedLists, isToTell, notAskedNow, oldListsLine, oldListsText, parseOldLists, questionOf, shownLists, withOldLists } from '../domain/old-lists.ts';
import { parseStoreSync } from '../domain/store-sync.ts';
import type { CommandStart } from '../domain/shell-line.ts';
import type { StoreSync, SyncWindow } from '../domain/store-sync.ts';
import type { Files } from './ports/files.ts';
import { HELD_EXIT } from './store-busy.ts';
import { windowOfStore } from './store-settings.ts';

type Places = { readonly files: Files; readonly home: string };
type StorePlaces = Places & { readonly store: string };

const pathOf = (home: string): string => `${home}/old-lists.json`;

const textAt = async (files: Files, path: string): Promise<string> => {
  const text = await files.readText(path);
  return text.ok ? text.value : '';
};

const pendingAt = async ({ files, home }: Places): Promise<string> => textAt(files, `${home}/pending-run.json`);

const listsAt = async ({ files, home }: Places): Promise<OldLists> => parseOldLists(await textAt(files, pathOf(home)));

const keep = async ({ files, home }: Places, before: OldLists, after: OldLists): Promise<void> => {
  if (oldListsText(after) !== oldListsText(before)) await files.writeText(pathOf(home), oldListsText(after));
};

// At the first set-up or collect of this version. `lists`: what an older set-up asked for, or nothing in a copy that this version
// makes: then no later look takes it for an older one.
export const noteOldLists = async ({ files, home }: Places, lists: OldLists): Promise<void> => {
  const noted = await files.readText(pathOf(home));
  if (!noted.ok && noted.error.kind === 'not-found') await files.writeText(pathOf(home), oldListsText(lists));
};

export const settleOldLists = async (places: Places, end: SetUpEnd): Promise<void> => {
  const before = await listsAt(places);
  await keep(places, before, afterSetUp(before, end, await pendingAt(places)));
};

type Start = CommandStart | null | undefined;

const lastSetUp = async ({ files, home }: Places): Promise<StoreSync | undefined> => {
  const sync = parseStoreSync(await textAt(files, `${home}/store-sync.json`));
  return sync.ok ? sync.value : undefined;
};

// For a store with no window of its own. A set-up that the store refused changed nothing.
const windowOfSetUp = (record: StoreSync | undefined): SyncWindow | undefined => (record?.end?.exitCode === HELD_EXIT ? undefined : record?.window);

// The command needs a sync tool that names the refused places, and the first day of the copy. Without one of them the question waits.
const questionAt = async (places: StorePlaces, lists: OldLists, start: Start): Promise<Question | undefined> => {
  if (start === null || start === undefined) return undefined;
  const record = await lastSetUp(places);
  const asked = notAskedNow(lists, record);
  const window = (await windowOfStore(places.files, places.store)) ?? windowOfSetUp(record);
  return window === undefined || asked.kinds.length === 0 ? undefined : questionOf(asked, start, window);
};

type OldNews = { readonly isTold: boolean; readonly inDigest: (digest: string) => string };
const NOTHING: OldNews = { isTold: false, inDigest: (digest) => digest };

// For `changes`: must the run ask? The mark is on the disk before the digest.
export const oldListsNews = async (places: StorePlaces, startedAt: string, start: Start): Promise<OldNews> => {
  const before = await listsAt(places);
  const pending = await pendingAt(places);
  if (!isToTell(before, startedAt, pending)) return NOTHING;
  const question = await questionAt(places, before, start);
  if (question === undefined) return NOTHING;
  await keep(places, before, shownLists(before, startedAt, pending));
  return { isTold: true, inDigest: (digest) => withOldLists(digest, question) };
};

// For `plan`: the line, when `changes` of this run asked.
export const oldListsForPlan = async (places: StorePlaces, startedAt: string, start: Start): Promise<string | null> => {
  const lists = await listsAt(places);
  if (lists.shownIn !== startedAt) return null;
  const question = await questionAt(places, lists, start);
  return question === undefined ? null : oldListsLine(question);
};

// After the close of a run: the owner heard it.
export const closeOldLists = async (places: Places, startedAt: string): Promise<void> => {
  const before = await listsAt(places);
  await keep(places, before, closedLists(before, startedAt));
};
