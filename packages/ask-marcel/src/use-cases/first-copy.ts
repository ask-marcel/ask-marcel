import type { AskedFlags, AskedSource, Waiting } from '../domain/asked-source.ts';
import {
  asAwaited,
  asNamed,
  askedSourcesOf,
  awaitedAsNamed,
  flagsOf,
  hasOwnName,
  holesOf,
  isInList,
  parseWaiting,
  roundsOf,
  waitingText,
  withAsked,
  withHeard,
  withoutAsked,
} from '../domain/asked-source.ts';
import type { Awaited, FirstCopy, NoMail } from '../domain/first-copy.ts';
import { CHOSEN_FILE, COMPLETE, parseFirstCopy, SET_UP_STOPPED, whyMissing } from '../domain/first-copy.ts';
import { ANSWERS_FILE, parseAnswers } from '../domain/new-places.ts';
import { isWrongName } from '../domain/plain-reason.ts';
import { hasSource, isSourceFolder } from '../domain/store-sources.ts';
import type { StoreSync } from '../domain/store-sync.ts';
import { parseStoreSync } from '../domain/store-sync.ts';
import { NO_OLD_LISTS, oldListsOf } from '../domain/old-lists.ts';
import { noteOldLists, settleOldLists } from './old-lists.ts';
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

// The names that the owner saw in the question on his new places.
const placeNames = async ({ files, home }: Places): Promise<ReadonlyMap<string, string>> => {
  const text = await files.readText(`${home}/${ANSWERS_FILE}`);
  return parseAnswers(text.ok ? text.value : '').names;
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

// The first look of this version at the set-up of `sync`: what can an older sync tool have left out? A copy with one set-up only and
// with the list of the sync tool is one of 0.4.0. It comes before a new record, and before the folders of a new set-up are there.
const noteOlder = async (places: Places, sync: StoreSync | undefined): Promise<void> => {
  const folders = await foldersOf(places);
  if (folders === undefined) return;
  const isOfNow = sync === undefined || (sync.earlier === null && (await listText(places)) !== undefined);
  await noteOldLists(places, isOfNow ? NO_OLD_LISTS : oldListsOf(sync, folders));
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
  await noteOlder(places, sync);
  if (before !== undefined && sync !== undefined) await keepWaiting(places, { sources: before, settled: sync.startedAt });
};

// How a sync that asked for sources ended. `done`: it got to its end. `taken`: it ran and stopped. `refused`: it did not
// start, or another one held the store, and then it heard of nothing.
export type AskedEnd = 'done' | 'taken' | 'refused';
// One run of the sync tool: the sources that it asked for, its end, and its last line when it failed.
export type AskedRun = { readonly flags: ReadonlyArray<string>; readonly end: AskedEnd; readonly failure?: string };
export type Settled = { readonly runs: ReadonlyArray<AskedRun>; readonly startedAt: string; readonly isLast?: true };

// After the runs that asked for sources, with one write for all of them: a crash between two writes would lose the later ones.
// One that stopped has in its list what is missing, so a source with a folder that the list does not name is there. A source with a name of its own has no folder that proves it, and one wrong name stops a sync before it
// takes the others: it is asked for one time more, and `isLast` says that this was that time, because a wrong name never comes.
// `startedAt`: the start of the last set-up. It gives the sources that nobody asks for any more and that the sync tool did not take.
export const settleAsked = async (places: Places, { runs, startedAt, isLast }: Settled): Promise<ReadonlyArray<AskedSource>> => {
  const asked = runs.map(({ flags, end }) => ({ end, sources: askedSourcesOf(flags, startedAt) }));
  const [folders, hasList] = [await foldersOf(places), (await listText(places)) !== undefined];
  // The sync tool writes its list before it reads the first one of Microsoft. With no list it heard nothing, and one team in the
  // folder does not prove that it heard of every team.
  const isTaken = ({ folder, isAll }: AskedSource): boolean => (folder === undefined ? isLast === true : folders?.has(folder) === true && (isAll !== true || hasList));
  const goneAt = (at: AskedEnd): AskedSources => asked.filter(({ end }) => end === at).flatMap(({ sources }) => sources);
  const taken = goneAt('taken').filter((one) => isTaken(one));
  // Each set-up of the sync tool since 0.4.0 writes the list. An older tool can lose a place once more.
  await settleOldLists(places, { startedAt, read: hasList ? flagsOf(goneAt('done')) : [], stopped: flagsOf(goneAt('taken')) });
  const before = await waitingAt(places);
  const waiting = withAsked(
    before?.sources ?? [],
    asked.flatMap(({ sources }) => sources)
  );
  const left = withoutAsked(waiting, [...goneAt('done'), ...taken]);
  const heard = withHeard(
    await stillWaiting(places, left),
    runs.filter(({ end }) => end !== 'refused')
  );
  await keepWaiting(places, { sources: heard, settled: startedAt });
  const list = (await listText(places)) ?? '';
  const names = await placeNames(places);
  return taken.filter((one) => hasOwnName(one) && !isInList(list, one)).map((one) => asNamed(one, names));
};

// Does the store have a calendar? Undefined: the program cannot tell.
export const hasCalendar = async (places: Places): Promise<boolean | undefined> => {
  const folders = await foldersOf(places);
  return folders?.has('Calendar');
};

// Has the store a source, or a list of what the owner asked for? Then each update goes on with it. A folder that cannot be listed has none.
export const hasAnySource = async ({ files, store }: Omit<Places, 'home'>, chosen: FirstCopy): Promise<boolean> => {
  const entries = await files.listEntries(store);
  return (entries.ok && hasSource(entries.value)) || chosen.missing.length + chosen.refused.length > 0;
};

// The first copy as it is now.
export const firstCopyNow = async (places: Places, sync: StoreSync | undefined): Promise<FirstCopy> => {
  const { chosen, unsure } = await listOfTool(places);
  const waiting = await stillWaiting(places, (await askedBefore(places, sync)) ?? []);
  // A set-up that ended and brought nothing: no update goes on with it.
  const isStopped = sync?.end !== null && !(await hasAnySource(places, chosen));
  const names = await placeNames(places);
  return {
    refused: chosen.refused.map((one) => awaitedAsNamed(one, names)),
    ...(unsure !== undefined && { unsure }),
    missing: [
      ...chosen.missing.map((one) => awaitedAsNamed(one, names)),
      ...waiting.map((one) => asAwaited(asNamed(one, names))).map((one) => (isStopped && !isWrongName(whyMissing(one)) ? { ...one, reason: SET_UP_STOPPED } : one)),
    ],
  };
};

// The source flags that a collect gives the sync tool after an update, for each run one list.
export const roundsToAsk = async (places: Places, sync: StoreSync | undefined): Promise<ReadonlyArray<AskedFlags>> => {
  const before = await askedBefore(places, sync);
  if (before === undefined) return [];
  const sources = await stillWaiting(places, before);
  if (sync !== undefined) {
    await noteOlder(places, sync);
    await keepWaiting(places, { sources, settled: sync.startedAt });
  }
  return roundsOf(sources);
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

// Why a store with no list of its messages has none, and then no run stops for that: the mail is still to come, Microsoft refuses it
// for good, or nobody asked for it: the sync tool keeps its list, which names no mail, and the store has no folder of the mail.
// Undefined: the program cannot tell, or the store lost the list of its messages.
export const noMailOf = async (places: Places): Promise<NoMail | undefined> => {
  const copy = await firstCopyAt(places);
  if (isMailMissing(copy)) return 'awaited';
  if (copy.refused.some(({ kind }) => kind === MAILBOX)) return 'refused';
  if (copy.unsure !== undefined) return undefined;
  const listed = await places.files.listEntries(places.store);
  return listed.ok && listed.value.every(({ name }) => name !== 'Mailbox') ? 'absent' : undefined;
};

// The same, for a program that did not look for the list of messages.
export const noMailNow = async (places: Places): Promise<NoMail | undefined> => {
  const index = await places.files.exists(`${places.store}/Mailbox/_meta/messages.jsonl`);
  return index.ok && !index.value ? noMailOf(places) : undefined;
};
