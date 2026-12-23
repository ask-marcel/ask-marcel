import type { Awaited, FirstCopy } from '../domain/first-copy.ts';
import { asAwaited, CHOSEN_FILE, COMPLETE, flagsOf, holesOf, parseFirstCopy, whyMissing } from '../domain/first-copy.ts';
import { isSourceFolder } from '../domain/store-sources.ts';
import type { StoreSync } from '../domain/store-sync.ts';
import { parseStoreSync } from '../domain/store-sync.ts';
import { jsonFieldsOf } from '../domain/utilities/json-fields.ts';
import type { Files } from './ports/files.ts';

const MAILBOX = 'mailbox';

type Places = { readonly files: Files; readonly store: string; readonly home: string };

// What the sync tool itself says. Undefined: it keeps no list, or not one that can be read.
export const chosenSources = async ({ files, store }: Omit<Places, 'home'>): Promise<FirstCopy | undefined> => {
  const text = await files.readText(`${store}/${CHOSEN_FILE}`);
  return text.ok ? parseFirstCopy(text.value) : undefined;
};

// Says that the sync tool heard of each source of the set-ups. From then on its own list counts, and a source that the owner
// takes out of the store does not come back. A later set-up that it stopped and did not keep takes the mark back (`dropAsked`).
const markPath = (home: string): string => `${home}/first-copy.json`;
export const keepAsked = async ({ files, home }: Pick<Places, 'files' | 'home'>): Promise<void> => {
  await files.writeText(markPath(home), `${JSON.stringify({ asked: true })}\n`);
};
export const dropAsked = async ({ files, home }: Pick<Places, 'files' | 'home'>): Promise<void> => {
  await files.writeText(markPath(home), `${JSON.stringify({ asked: false })}\n`);
};
const hasMark = async ({ files, home }: Places): Promise<boolean> => {
  const mark = await files.readText(markPath(home));
  return mark.ok && jsonFieldsOf(mark.value)['asked'] === true;
};

const foldersOf = async ({ files, store }: Places): Promise<ReadonlySet<string> | undefined> => {
  const listed = await files.listEntries(store);
  if (!listed.ok) return undefined;
  const names = listed.value.filter((entry) => isSourceFolder(entry)).map((entry) => entry.name);
  // A mailbox whose copy stopped has a folder with no list of its messages.
  const index = await files.exists(`${store}/Mailbox/_meta/messages.jsonl`);
  return new Set(index.ok && index.value ? names : names.filter((name) => name !== 'Mailbox'));
};

type Holes = ReturnType<typeof holesOf>;

// The sources that an older sync tool did not get and forgot. None when the program cannot tell, or when they were asked
// for again (`isAsked`). The ones of the list (`chosen`) are no holes: the sync tool knows them.
const holesIn = async (places: Places, sync: StoreSync | undefined, chosen: FirstCopy): Promise<{ readonly holes: Holes; readonly isAsked: boolean }> => {
  if (sync === undefined || (await hasMark(places))) return { holes: [], isAsked: true };
  const folders = await foldersOf(places);
  if (folders === undefined) return { holes: [], isAsked: true };
  const known = new Set([...chosen.missing, ...chosen.refused].map(({ kind }) => kind));
  return { holes: holesOf(sync.sources, sync.earlier === null, folders).filter(({ kind }) => !known.has(kind)), isAsked: false };
};

// The first copy as it is now.
export const firstCopyNow = async (places: Places, sync: StoreSync | undefined): Promise<FirstCopy> => {
  const chosen = (await chosenSources(places)) ?? COMPLETE;
  const { holes } = await holesIn(places, sync, chosen);
  return { ...chosen, missing: [...chosen.missing, ...holes.map((hole) => asAwaited(hole))] };
};

// The source flags that a collect gives the sync tool one time, after an update. With nothing to ask for, it keeps the mark.
export const flagsToAsk = async (places: Places, sync: StoreSync | undefined): Promise<ReadonlyArray<string>> => {
  const { holes, isAsked } = await holesIn(places, sync, (await chosenSources(places)) ?? COMPLETE);
  if (!isAsked && holes.length === 0) await keepAsked(places);
  return flagsOf(holes);
};

// What `store-setup` and `check` print, with each reason in plain words.
export type NotCopied = { readonly source: string; readonly reason: string };

export const notCopiedOf = (missing: ReadonlyArray<Awaited>): ReadonlyArray<NotCopied> => missing.map((one) => ({ source: one.name, reason: whyMissing(one) }));

export const isMailMissing = ({ missing }: FirstCopy): boolean => missing.some(({ kind }) => kind === MAILBOX);

// Does the store wait for the mail, or does Microsoft refuse it for good? Then it has no list of messages, and no run stops for that.
export const isMailAwaited = async (places: Places): Promise<boolean> => {
  const chosen = (await chosenSources(places)) ?? COMPLETE;
  if ([...chosen.missing, ...chosen.refused].some(({ kind }) => kind === MAILBOX)) return true;
  const record = await places.files.readText(`${places.home}/store-sync.json`);
  const sync = record.ok ? parseStoreSync(record.value) : undefined;
  return sync?.ok === true && isMailMissing(await firstCopyNow(places, sync.value));
};
