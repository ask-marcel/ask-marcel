import type { AskedSource, Waiting } from '../domain/asked-source.ts';
import { asAwaited, askedSourcesOf, flagsOf, holesOf, isInList, parseWaiting, perhapsShortOf, waitingText, withAsked, withoutAsked } from '../domain/asked-source.ts';
import type { Awaited, FirstCopy } from '../domain/first-copy.ts';
import { CHOSEN_FILE, COMPLETE, parseFirstCopy, whyMissing } from '../domain/first-copy.ts';
import { isSourceFolder } from '../domain/store-sources.ts';
import type { StoreSync } from '../domain/store-sync.ts';
import { parseStoreSync } from '../domain/store-sync.ts';
import type { Files } from './ports/files.ts';

const MAILBOX = 'mailbox';

type Places = { readonly files: Files; readonly store: string; readonly home: string };

// What the sync tool itself says.
const listOfTool = async ({ files, store }: Omit<Places, 'home'>): Promise<{ readonly chosen: FirstCopy; readonly unsure?: 'no-list' | 'damaged' }> => {
  const text = await files.readText(`${store}/${CHOSEN_FILE}`);
  if (!text.ok) return { chosen: COMPLETE, unsure: text.error.kind === 'not-found' ? 'no-list' : 'damaged' };
  const chosen = parseFirstCopy(text.value);
  return chosen === undefined ? { chosen: COMPLETE, unsure: 'damaged' } : { chosen };
};

// The same. Undefined: it keeps no list, or not one that can be read.
export const chosenSources = async (places: Omit<Places, 'home'>): Promise<FirstCopy | undefined> => {
  const { chosen, unsure } = await listOfTool(places);
  return unsure === undefined ? chosen : undefined;
};

type AskedSources = ReadonlyArray<AskedSource>;

const listText = async ({ files, store }: Omit<Places, 'home'>): Promise<string | undefined> => {
  const text = await files.readText(`${store}/${CHOSEN_FILE}`);
  return text.ok && parseFirstCopy(text.value) !== undefined ? text.value : undefined;
};

// The top folders of the store that hold a source, or nothing when the program cannot tell.
const foldersOf = async ({ files, store }: Places): Promise<ReadonlySet<string> | undefined> => {
  const listed = await files.listEntries(store);
  if (!listed.ok) return undefined;
  const names = listed.value.filter((entry) => isSourceFolder(entry)).map((entry) => entry.name);
  // A mailbox whose copy stopped has a folder with no list of its messages.
  const index = await files.exists(`${store}/Mailbox/_meta/messages.jsonl`);
  return new Set(index.ok && index.value ? names : names.filter((name) => name !== 'Mailbox'));
};

// The file of the sources that a set-up asked for and that the sync tool perhaps did not take. From then on a source that the
// owner takes out of the store does not come back.
const waitingPath = (home: string): string => `${home}/first-copy.json`;
const waitingAt = async ({ files, home }: Places): Promise<Waiting | undefined> => {
  const text = await files.readText(waitingPath(home));
  return text.ok ? parseWaiting(text.value) : undefined;
};
const keepWaiting = async ({ files, home }: Places, waiting: Waiting): Promise<void> => {
  await files.writeText(waitingPath(home), waitingText(waiting));
};

// What the set-ups asked for until now. `sync`: the record of the last one. One with no end was stopped by a crash, and
// nobody knows what the sync tool heard of it. With no file, only the sources that an older sync tool did not get and
// forgot. Undefined: the program cannot tell.
const askedBefore = async (places: Places, sync: StoreSync | undefined): Promise<AskedSources | undefined> => {
  const waiting = await waitingAt(places);
  if (sync === undefined) return waiting?.sources;
  if (waiting !== undefined)
    return sync.end === null && sync.startedAt !== waiting.settled ? withAsked(waiting.sources, askedSourcesOf(sync.sources, sync.startedAt)) : waiting.sources;
  const folders = await foldersOf(places);
  return folders === undefined ? undefined : holesOf({ ...sync, isFirst: sync.earlier === null }, folders);
};

// What is there and is asked for one time more. Only as long as there is no file of what is waited for: the first collect or
// set-up of this version makes it.
const askedOnceMore = async (places: Places, sync: StoreSync | undefined): Promise<AskedSources> => {
  if (sync === undefined || (await waitingAt(places)) !== undefined) return [];
  const folders = await foldersOf(places);
  return folders === undefined ? [] : perhapsShortOf({ ...sync, isFirst: sync.earlier === null }, folders);
};

// Without the sources that the sync tool has in its list, and without one that is in the store. The folder of `--teams all`
// proves nothing here: it can have one single team in it.
const stillWaiting = async (places: Places, waiting: AskedSources): Promise<AskedSources> => {
  const [list = '', folders] = [await listText(places), await foldersOf(places)];
  return waiting.filter((one) => !isInList(list, one) && (one.isAll === true || folders?.has(one.folder ?? '') !== true));
};

// Before a set-up writes its record over the one of `sync`: what that one still waits for goes into the file.
export const carryAsked = async (places: Places, sync: StoreSync | undefined): Promise<void> => {
  const before = sync === undefined ? undefined : await askedBefore(places, sync);
  const again = await askedOnceMore(places, sync);
  if (before !== undefined && sync !== undefined) await keepWaiting(places, { sources: [...before, ...again], settled: sync.startedAt });
};

// How a sync that asked for sources ended. `done`: it got to its end. `taken`: it ran and stopped. `refused`: it did not
// start, or another one held the store, and then it heard of nothing.
export type AskedEnd = 'done' | 'taken' | 'refused';
export type Settled = { readonly flags: ReadonlyArray<string>; readonly end: AskedEnd; readonly startedAt: string; readonly isLast?: true };

// After a sync that asked for `flags`. One that stopped has in its list what is missing, so a source with a folder that the
// list does not name is there. `isLast`: a source with a name of its own is asked for one time more only, because a wrong name never comes.
// `startedAt`: the start of the last set-up.
export const settleAsked = async (places: Places, { flags, end, startedAt, isLast }: Settled): Promise<void> => {
  const asked = askedSourcesOf(flags, startedAt);
  const [folders, hasList] = [await foldersOf(places), (await listText(places)) !== undefined];
  const isTaken = ({ folder }: AskedSource): boolean => (folder === undefined ? hasList || isLast === true : folders?.has(folder) === true);
  const gone = asked.filter((one) => end === 'done' || (end === 'taken' && isTaken(one)));
  const before = await waitingAt(places);
  const waiting = withAsked(before?.sources ?? [], asked);
  await keepWaiting(places, { sources: await stillWaiting(places, withoutAsked(waiting, gone)), settled: startedAt });
};

// Does the store have a calendar? Undefined: the program cannot tell.
export const hasCalendar = async (places: Places): Promise<boolean | undefined> => {
  const folders = await foldersOf(places);
  return folders?.has('Calendar');
};

// The first copy as it is now.
export const firstCopyNow = async (places: Places, sync: StoreSync | undefined): Promise<FirstCopy> => {
  const { chosen, unsure } = await listOfTool(places);
  const waiting = await stillWaiting(places, (await askedBefore(places, sync)) ?? []);
  const again = await askedOnceMore(places, sync);
  return { ...chosen, ...(unsure !== undefined && { unsure }), again: again.map((one) => asAwaited(one)), missing: [...chosen.missing, ...waiting.map((one) => asAwaited(one))] };
};

// The source flags that a collect gives the sync tool one time, after an update.
export const flagsToAsk = async (places: Places, sync: StoreSync | undefined): Promise<ReadonlyArray<string>> => {
  const before = await askedBefore(places, sync);
  if (before === undefined) return [];
  const sources = await stillWaiting(places, [...before, ...(await askedOnceMore(places, sync))]);
  if (sync !== undefined) await keepWaiting(places, { sources, settled: sync.startedAt });
  return flagsOf(sources);
};

// What `store-setup` and `check` print, with each reason in plain words.
export type NotCopied = { readonly source: string; readonly reason: string };

export const notCopiedOf = (missing: ReadonlyArray<Awaited>): ReadonlyArray<NotCopied> => missing.map((one) => ({ source: one.name, reason: whyMissing(one) }));

export const isMailMissing = ({ missing }: FirstCopy): boolean => missing.some(({ kind }) => kind === MAILBOX);

// The same, with the record of the last set-up as it is in the workspace folder.
export const firstCopyAt = async (places: Places): Promise<FirstCopy> => {
  const record = await places.files.readText(`${places.home}/store-sync.json`);
  const sync = record.ok ? parseStoreSync(record.value) : undefined;
  return firstCopyNow(places, sync?.ok === true ? sync.value : undefined);
};

// Does the store wait for the mail, or does Microsoft refuse it for good? Then it has no list of messages, and no run stops for that.
export const isMailAwaited = async (places: Places): Promise<boolean> => {
  const { missing, refused } = await firstCopyAt(places);
  return [...missing, ...refused].some(({ kind }) => kind === MAILBOX);
};
