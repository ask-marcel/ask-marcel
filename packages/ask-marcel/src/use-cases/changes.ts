import type { Change, FileChange } from '../domain/changes.ts';
import { nothingNewWords } from '../domain/copy-age.ts';
import { dayStart } from '../domain/calendar-day.ts';
import { inboxFoldersOf, parseFolderRules } from '../domain/folder-rules.ts';
import type { InboxList } from '../domain/inbox-list.ts';
import { inboxListOf, inboxListText } from '../domain/inbox-list.ts';
import { renderDigest, withPluginsChanged, withTaskDays } from '../domain/digest.ts';
import { nameOf } from '../domain/failed-part.ts';
import { isPlanBehind, withFailedSources } from '../domain/failed-source.ts';
import { withNoAccess } from '../domain/no-access-whole.ts';
import type { WholePlace } from '../domain/problem-file.ts';
import type { LateFolder } from '../domain/late-source.ts';
import { cameFolders, lateOf } from '../domain/late-source.ts';
import { withFirstCopy, withNoMail } from '../domain/first-copy-view.ts';
import type { DayFix } from '../domain/task-days.ts';
import type { AccountedPlugin, PluginChange } from '../domain/plugin-receipt.ts';
import { parseReceipt, pluginsChangedOf } from '../domain/plugin-receipt.ts';
import type { NewTaskList } from '../domain/todo-rewrite.ts';
import { outputFolders } from '../domain/plugin-outputs.ts';
import type { Plugin } from '../domain/plugin.ts';
import type { Result } from '../domain/result.ts';
import { ok } from '../domain/result.ts';
import { readToOf } from '../domain/read-border.ts';
import { collectStartOf } from '../domain/run-state.ts';
import { isChatNote } from '../domain/chat-news.ts';
import { indexCopyPath, runStamp } from '../domain/run-stamp.ts';
import type { Earlier } from '../domain/store-sync.ts';
import { extensionFor, isExtensionMessage, isExtensionNote } from '../domain/store-sync.ts';
import { cameAgain } from './came-again.ts';
import { cutChatsNews } from './cut-chats.ts';
import type { Clock } from './ports/clock.ts';
import type { CommandStart } from '../domain/shell-line.ts';
import type { Files } from './ports/files.ts';
import type { Logger } from './ports/logger.ts';
import type { StepError } from './ports/step-error.ts';
import type { MessageIndex, Store } from './ports/store.ts';
import { failedSources } from './failed-sources.ts';
import { firstCopyNews } from './first-copy-news.ts';
import { firstRunDigest } from './first-run-digest.ts';
import { withChatMessages } from './chat-news.ts';
import { withOlderFilesLast } from './older-files.ts';
import { withSourceNames } from './synced-sources.ts';
import { withNewChats } from './new-chats.ts';
import type { Found } from './find-changes.ts';
import { findNoAccess } from './find-no-access.ts';
import { findChanges, NO_MESSAGES, readMessages } from './find-changes.ts';
import type { Alone } from './alone.ts';
import { correctTaskDays } from './correct-task-days.ts';
import { rewrittenNotes } from './group-rewrites.ts';
import { judgeLate, lookForLate } from './late-sources.ts';
import { lookBackNews } from './look-back.ts';
import { oldListsNews } from './old-lists.ts';
import { newDayOf, NO_NEW_DAY } from './new-day.ts';
import { newTaskLists } from './new-task-lists.ts';
import { rewrittenCards } from './planner-rewrites.ts';
import { rewrittenTasks } from './todo-rewrites.ts';
import { runCollectPath, summaryPath } from './open-runs.ts';
import { readPruneSetting } from './read-prune-setting.ts';
import { prunedBefore } from '../domain/store-prune.ts';
import { readCollect } from './read-collect.ts';
import { zoneOf } from './plan-inputs.ts';
import { readRunState } from './read-run-state.ts';
import { storeSettingsPath } from './store-settings.ts';
import { readSyncRecord } from './store-sync.ts';
import { waitingMailNews } from './waiting-mail.ts';
import { writeFiles } from './write-files.ts';

// The first run has no cursor: `since` is then 2 days before the run, for the sources that the skill reads live (the chats).
const FIRST_RUN_DAYS = 2;

export type ChangesSummary = {
  readonly stamp: string;
  // First run: no cursor yet, so the store is the baseline and nothing is news.
  readonly baseline: boolean;
  // Nothing changed after the cursor, and the last plans name each source that fails and each chat that refuses the owner: the skill stops the run with no plan.
  readonly nothingNew: boolean;
  readonly since: string;
  readonly news: number;
  readonly owner: number;
  readonly badLines: number;
  // The changes that the skill made itself (named in `writes.jsonl`), left out of news and owner changes.
  readonly ownWrites: number;
  // What a store sync added to a store that it extended (older days, new sources), and each group thread note that ask-marcel-office-sync
  // wrote again with no change: a baseline one time, left out of news.
  readonly extensionBaseline: number;
  readonly changesFile: string;
  readonly digestFile: string;
  // From the problem files of ask-marcel-office-sync since the last run: the shared files that the owner cannot open, the new full
  // chats and channels that refuse the owner, the lines that the program could not read, and true when ask-marcel-office-sync can have
  // deleted a run folder after the cursor. The list is in `noAccessFile`.
  readonly noAccess: number;
  readonly noAccessWhole: number;
  readonly noAccessUnread: number;
  readonly noAccessGap: boolean;
  readonly noAccessFile: string;
  // The mails that ask-marcel-office-sync pruned since the last run (`.marcel/store-prune.json`): not news and not owner changes.
  readonly pruned: number;
  // The mails that left Deleted Items for good: not owner changes. Only when there are some.
  readonly emptied?: number;
  // The Inbox threads of the store at the end of the collect: the work list of the clean-up, and what `plan` checks
  // the clean-up counts against. `inboxThreads` is null when `folder-rules.md` names no folder with the role inbox.
  readonly inboxFile: string;
  readonly inboxThreads: number | null;
  // The rule and agent plugins that are new, changed or removed since the last close (`.marcel/plugins-applied.json`):
  // the run reads them again. Empty with no last receipt: the first run after the update is a baseline.
  readonly pluginsChanged: ReadonlyArray<PluginChange>;
  // The plugins with `always: true`: due in each run, also when nothing is new.
  readonly alwaysDue: ReadonlyArray<string>;
  // The sources that the last update of the store could not read. Only when there are some. The digest gives the reasons.
  readonly failedSources?: ReadonlyArray<string>;
  // The sources of the first copy that are not in the store yet. Only when there are some.
  readonly notCopied?: ReadonlyArray<string>;
  // Nothing is new, but it is a new day of the owner, and these open items are due or late: the run makes the plan of today (`new-day.ts`).
  // Only when there are some.
  readonly dueItems?: ReadonlyArray<number>;
};

export type ChangesDeps = {
  readonly files: Files;
  readonly store: Store;
  readonly clock: Clock;
  readonly logger: Logger;
  // The `.marcel` folder of the workspace, and the ask-marcel-office-sync store.
  readonly home: string;
  readonly storeFolder: string;
  // The workspace folder (an `output` path is from it) and the plugins of the run.
  readonly workspace: string;
  readonly plugins: ReadonlyArray<Plugin>;
  // The rule and agent plugins of the folder now, with the hash of each file.
  readonly accounted: ReadonlyArray<AccountedPlugin>;
  // The record of the last store sync, `.marcel/store-sync.json`.
  readonly marker: string;
  // The words that start a set-up of this workspace, or null with an older sync tool (`old-lists.ts`).
  readonly setUpCommand?: CommandStart | null;
  // The zone of this computer, when the profile and the store name none (UTC with no such zone).
  readonly computerZone?: string;
  // Keeps the due days that it corrects and an `items --input` of the same moment apart.
  readonly aloneOnItems?: Alone;
};

// Takes the path of the JSON that `collect` printed: the run folder is named after the start of that collect.
export type Changes = (collectFile: string) => Promise<Result<ChangesSummary, StepError>>;

const countOf = (changes: ReadonlyArray<Change>, group: Change['group']): number => changes.filter((change) => change.group === group).length;

// A new message, or a note, that the extension added.
const isAdded = (earlier: Earlier, change: Change): boolean => {
  if (change.source === 'mail') return change.kind === 'new' && isExtensionMessage(earlier, change.at);
  return change.source === 'file' && isExtensionNote(earlier, change.path);
};

type Kept = Found & {
  readonly extensionBaseline: number;
  readonly newLists?: ReadonlyArray<NewTaskList>;
  readonly isChatExact?: boolean;
  readonly newChats?: ReadonlyArray<FileChange>;
};
// `newChats`: the chat day notes that the extension added. `days`: the due days of To Do tasks that the store update corrected.
// `older`: the items of the late sources of the first copy that are only counted. `again`: the ones that came a second time.
type Counted = { readonly older: ReadonlyMap<string, number>; readonly again: ReadonlyMap<string, number> };
type Judged = Kept & Counted & { readonly days: ReadonlyArray<DayFix> };

const withoutExtension = (found: Kept, earlier: Earlier | undefined): Kept => {
  if (earlier === undefined) return found;
  const changes = found.changes.filter((change) => !isAdded(earlier, change));
  const newChats = found.changes.flatMap((change) => (change.source === 'file' && isChatNote(change.path) && isAdded(earlier, change) ? [change] : []));
  return { ...found, changes, newChats, extensionBaseline: found.extensionBaseline + found.changes.length - changes.length };
};

// A late source of the first copy is no extension: its last days are news (`late-source.ts`). So its items are judged by themselves, and
// the steps after this one take only the other ones. `count`: how many are only counted.
type LateItems = { readonly found: Found; readonly late: ReadonlyArray<Change>; readonly older: ReadonlyMap<string, number>; readonly count: number };
const takeLate = async (deps: ChangesDeps, found: Found, late: ReadonlyArray<LateFolder>): Promise<LateItems> => {
  const { changes, older } = await judgeLate(deps, late, found.changes, Date.parse(found.since));
  const rest = found.changes.filter((change) => lateOf(late, change) === undefined);
  return { found: { ...found, changes: rest }, late: changes, older, count: older.values().reduce((sum, one) => sum + one, 0) };
};

// Without the notes of tasks, of cards and of group threads that ask-marcel-office-sync wrote again with no change at the source.
const withoutRewrites = async (deps: ChangesDeps, kept: Kept, readTo: number): Promise<Kept> => {
  const cursor = Date.parse(kept.since);
  const [threads, tasks] = [await rewrittenNotes(deps, kept.changes, cursor, readTo), await rewrittenTasks(deps, kept.changes, cursor)];
  const cards = await rewrittenCards(deps, kept.changes, cursor, deps.clock.now());
  const rewritten = threads.union(tasks).union(cards);
  const changes = kept.changes.filter((change) => change.source !== 'file' || !rewritten.has(change.path));
  return { ...kept, changes, extensionBaseline: kept.extensionBaseline + kept.changes.length - changes.length };
};

const sumOf = (one: ReadonlyMap<string, number>, other: ReadonlyMap<string, number>): ReadonlyMap<string, number> =>
  new Map([...one, ...[...other].map(([source, count]) => [source, count + (one.get(source) ?? 0)] as const)]);

// The last extension brought no source that the copy had before, in the folder of another one.
const withFolders = (earlier: Earlier | undefined, folders: ReadonlyArray<string>): Earlier | undefined =>
  earlier === undefined ? undefined : { ...earlier, sources: [...earlier.sources, ...folders] };

// Without what the copy brought and no person changed: the items that came a second time, the late sources, the notes that were only written again, the sources that
// came in a set-up that failed, and then the rest of the last extension.
type Since = { readonly cursor: string; readonly lastStart: string; readonly readTo: number };
type Known = Omit<LateItems, 'found'> & Counted & { readonly kept: Kept };
const takeKnown = async (deps: ChangesDeps, found: Found, late: ReadonlyArray<LateFolder>, { cursor, lastStart, readTo }: Since): Promise<Known> => {
  const sync = await readSyncRecord(deps);
  const again = await cameAgain(deps, found.changes, Date.parse(cursor), Math.min(Date.parse(lastStart), readTo));
  const first = await takeLate(deps, { ...found, changes: found.changes.filter((change) => change.source !== 'file' || !again.told.has(change.path)) }, late);
  const { extensionBaseline, ...news } = await withoutRewrites(deps, { ...first.found, extensionBaseline: 0 }, readTo);
  const came = await takeLate(deps, news, cameFolders(sync, cursor));
  const kept = withoutExtension({ ...came.found, extensionBaseline }, withFolders(extensionFor(sync, cursor), again.folders));
  return { kept, late: [...first.late, ...came.late], older: sumOf(first.older, came.older), again: again.counts, count: first.count + came.count + again.told.size };
};

// Without the older tasks of a To Do list that is copied for the first time: the digest names the list in one line.
const withoutNewLists = async (deps: ChangesDeps, kept: Kept, lastStart: string): Promise<Kept> => {
  const { lists, older } = await newTaskLists(deps, kept.changes, Date.parse(kept.since), Date.parse(lastStart));
  const changes = kept.changes.filter((change) => change.source !== 'file' || !older.has(change.path));
  return { ...kept, changes, newLists: lists, extensionBaseline: kept.extensionBaseline + older.size };
};

// The Inbox threads of the index, for the folders with the role inbox in `folder-rules.md`.
const inboxOf = async (deps: ChangesDeps, index: MessageIndex, at: string): Promise<InboxList> => {
  const rules = await deps.files.readText(`${deps.home}/memory/folder-rules.md`);
  return inboxListOf(index.messages, inboxFoldersOf(parseFolderRules(rules.ok ? rules.value : '')), at);
};

// The plugins to read again (compared with the last receipt), and the plugins that are due in each run.
const pluginNewsOf = async (deps: ChangesDeps): Promise<Pick<ChangesSummary, 'pluginsChanged' | 'alwaysDue'>> => {
  const text = await deps.files.readText(`${deps.home}/plugins-applied.json`);
  const last = text.ok ? parseReceipt(text.value) : undefined;
  return { pluginsChanged: pluginsChangedOf(last, deps.accounted), alwaysDue: deps.accounted.filter((plugin) => plugin.always).map((plugin) => plugin.name) };
};

// The sources that fail: their names for the summary, their section of the digest, and if the last plan leaves one out.
type Failing = { readonly names: Pick<ChangesSummary, 'failedSources'>; readonly isPlanBehind: boolean; readonly inDigest: (digest: string, isChatExact: boolean) => string };

const failedOf = async (deps: ChangesDeps, now: Date, run: { readonly startedAt: string; readonly cursor: string }): Promise<Failing> => {
  const state = await failedSources(deps.files, deps.home, deps.storeFolder, run);
  if (state === undefined) return { names: {}, isPlanBehind: false, inDigest: (digest) => digest };
  const names = state.sources.length === 0 ? {} : { failedSources: state.sources.map((one) => nameOf(one)) };
  return { names, isPlanBehind: isPlanBehind(state, now), inDigest: (digest, isChatExact) => withFailedSources(digest, state, now, isChatExact) };
};

type Writes = Parameters<typeof writeFiles>[2];

// The collect of this run, which another run can write over, and the message index as this run reads it, for the snapshot
// that `done` keeps.
const copiesOf = async (deps: ChangesDeps, stamp: string, collect: string): Promise<Writes> => {
  const text = await deps.files.readText(`${deps.storeFolder}/Mailbox/_meta/messages.jsonl`);
  const index: Writes = text.ok ? [[indexCopyPath(deps.home, stamp), text.value]] : [];
  return [...index, [runCollectPath(deps.home, stamp), collect]];
};

// `whole`: the new chats and channels that refuse the owner.
const digestOf = (found: Judged, counts: { readonly news: number; readonly owner: number }, whole: ReadonlyArray<WholePlace>): string => {
  const { since, emptied, newLists = [], again, days, changes } = found;
  return withNoAccess(withTaskDays(renderDigest({ since, ...counts, emptied, newLists, again, corrected: days.length }, changes), days), whole);
};

// After a small fetch, the digest of a run with nothing new says from when the other sources are.
const withAge = async (
  deps: ChangesDeps,
  digest: string,
  age: { readonly at: string; readonly since: string; readonly restAsOf: string | undefined; readonly isNothingNew: boolean }
): Promise<string> => {
  const { restAsOf, isNothingNew, ...times } = age;
  if (restAsOf === undefined || !isNothingNew) return digest;
  const storeConfig = await storeSettingsPath(deps.files, deps.storeFolder);
  const { zone } = await zoneOf(deps.files, { profile: `${deps.home}/memory/profile.md`, storeConfig }, deps.computerZone ?? 'UTC');
  return `${digest.trimEnd()}\n\n${nothingNewWords({ ...times, restAsOf }, zone)}`;
};

const summaryText = (summary: ChangesSummary): string => `${JSON.stringify({ ...summary, ...(!summary.nothingNew && { needsPlan: true }) }, null, 2)}\n`;

// Nothing to tell. A corrected day makes the plan again, and so do a new chat or channel that refuses the owner (`whole`), and each line
// that the last plan does not have (`behind`).
const isSilent = ({ changes, newLists = [], days, older, again }: Judged, whole: number, behind: ReadonlyArray<boolean>): boolean =>
  changes.length + newLists.length + days.length + whole + older.size + again.size === 0 && !behind.includes(true);

// `at`: the end time of the collect of the run. `restAsOf`: only after a small fetch.
const report = async (
  deps: ChangesDeps,
  when: { readonly startedAt: string; readonly stamp: string; readonly at: string; readonly copies: Writes; readonly restAsOf: string | undefined },
  index: MessageIndex,
  found: Judged,
  baseline: boolean
): Promise<Result<ChangesSummary, StepError>> => {
  const { startedAt, stamp, at, copies } = when;
  const { badLines } = index;
  const { isChatExact = false } = found;
  const run = `${deps.home}/runs/${stamp}`;
  const now = deps.clock.now();
  const failed = await failedOf(deps, now, { startedAt, cursor: found.since });
  // At the first run, each problem file counts. After it, each one written after the cursor (`since`).
  const { list, writes, isCut } = await findNoAccess(deps, { cursor: baseline ? undefined : found.since, startedAt, at, now });
  const copy = await firstCopyNews({ files: deps.files, store: deps.storeFolder, home: deps.home }, startedAt);
  const cutChats = await cutChatsNews(deps.files, deps.home, startedAt, isCut);
  const waiting = await waitingMailNews({ files: deps.files, store: deps.storeFolder, home: deps.home }, startedAt, when.restAsOf);
  const oldLists = await oldListsNews({ ...deps, store: deps.storeFolder }, startedAt, deps.setUpCommand);
  const lookBack = await lookBackNews(deps.files, deps.home);
  const [news, owner] = [countOf(found.changes, 'news'), countOf(found.changes, 'owner')];
  const isQuiet = !baseline && isSilent(found, list.whole.length, [failed.isPlanBehind, copy.isBehind, cutChats.isTold, waiting.isTold, oldLists.isTold, lookBack.isTold]);
  const day = isQuiet ? await newDayOf(deps, now) : NO_NEW_DAY;
  const summary = {
    stamp,
    baseline,
    nothingNew: isQuiet && !day.isTold,
    since: found.since,
    news,
    owner,
    badLines,
    ownWrites: found.ownWrites,
    extensionBaseline: found.extensionBaseline,
  };
  const counts = { noAccess: list.files.length, noAccessWhole: list.whole.length, noAccessUnread: list.unread.length, noAccessGap: list.gap };
  const inbox = await inboxOf(deps, index, at);
  const inboxThreads = inbox.folders.length === 0 ? null : inbox.threads.length;
  deps.logger.info('changes.found', { baseline, news, owner, pruned: found.pruned, ...counts, inboxThreads });
  const rows = found.changes.map((change) => `${JSON.stringify(change)}\n`).join('');
  const pluginNews = await pluginNewsOf(deps);
  const base = withPluginsChanged(baseline ? await firstRunDigest(deps.files, deps.home) : digestOf(found, { news, owner }, list.whole), pluginNews.pluginsChanged);
  const inCopy = oldLists.inDigest(cutChats.inDigest(base));
  const said = failed.inDigest(waiting.inDigest(inCopy), isChatExact);
  const whole = withFirstCopy(withNoMail(said, copy.news), { ...copy.news, older: found.older }, copy.isBehind);
  const digest = await withAge(deps, lookBack.inDigest(day.inDigest(whole)), { at: startedAt, since: found.since, restAsOf: when.restAsOf, isNothingNew: summary.nothingNew });
  const full = {
    ...summary,
    changesFile: `${run}/changes.jsonl`,
    digestFile: `${run}/digest.md`,
    ...counts,
    noAccessFile: `${run}/no-access.json`,
    pruned: found.pruned,
    ...(found.emptied > 0 && { emptied: found.emptied }),
    inboxFile: `${run}/inbox.json`,
    inboxThreads,
    ...pluginNews,
    ...failed.names,
    ...copy.names,
    ...day.names,
  };
  // `done` reads `nothingNew` in the summary: with nothing new, only the `always` plugins need a receipt entry. With
  // `needsPlan`, it closes only after a plan (`plan-before-close.ts`).
  const written = await writeFiles(deps.files, 'writeChanges', [
    [full.changesFile, rows],
    [full.digestFile, digest],
    ...copies,
    [full.noAccessFile, `${JSON.stringify(list, null, 2)}\n`],
    ...writes,
    [full.inboxFile, inboxListText(inbox)],
    [summaryPath(deps.home, stamp), summaryText(full)],
  ]);
  return written.ok ? ok(full) : written;
};

export const createChanges =
  (deps: ChangesDeps): Changes =>
  async (collectFile) => {
    const collected = await readCollect(deps.files, collectFile);
    if (!collected.ok) return collected;
    const { startedAt, endedAt, restAsOf } = collected.value.record;
    const stamp = runStamp(new Date(startedAt));
    // The copy first, then the messages: a mail that comes between the two reads is news two times, and never lost.
    const copies = await copiesOf(deps, stamp, collected.value.text);
    const index = await readMessages(deps);
    if (!index.ok) return index;
    // A store with no mail yet has nothing to copy, and `done` needs a snapshot: an empty one, so that its mail is news later.
    const empty: Writes = index.value === NO_MESSAGES ? [[indexCopyPath(deps.home, stamp), '']] : [];
    const when = { startedAt, stamp, at: endedAt, copies: [...copies, ...empty], restAsOf };
    const state = await readRunState(deps.files, deps.home);
    if (!state.ok) return state;
    const late = await lookForLate({ files: deps.files, store: deps.storeFolder, home: deps.home }, { state: state.value, at: endedAt });
    if (state.value === undefined)
      return report(
        deps,
        when,
        index.value,
        { since: dayStart(deps.clock.now(), FIRST_RUN_DAYS), changes: [], ownWrites: 0, extensionBaseline: 0, pruned: 0, emptied: 0, days: [], older: new Map(), again: new Map() },
        true
      );
    const setting = await readPruneSetting(deps.files, deps.home);
    if (!setting.ok) return setting;
    const limit = setting.value === undefined ? undefined : prunedBefore(deps.clock.now(), setting.value);
    const found = await findChanges(deps, state.value, index.value, outputFolders(deps.plugins, deps.workspace), limit);
    if (!found.ok) return found;
    const readTo = readToOf(state.value);
    const taken = await takeKnown(deps, found.value, late, { cursor: state.value.cursor, lastStart: collectStartOf(state.value), readTo });
    const days = await correctTaskDays(deps, Date.parse(state.value.cursor));
    if (!days.ok) return days;
    const listed = await withoutNewLists(deps, taken.kept, collectStartOf(state.value));
    const chats = await withChatMessages(deps, [...listed.changes, ...taken.late], Date.parse(state.value.cursor), deps.clock.now());
    const all = await withNewChats(deps, { ...listed, changes: chats.changes }, collectStartOf(state.value));
    const counts = { extensionBaseline: all.extensionBaseline + taken.count, older: taken.older, again: taken.again };
    const last = { cursor: Date.parse(state.value.cursor), lastStart: Math.min(Date.parse(collectStartOf(state.value)), readTo), now: deps.clock.now() };
    const changes = await withSourceNames(deps.files, deps.storeFolder, await withOlderFilesLast(deps, all.changes, last));
    return report(deps, when, index.value, { ...listed, ...all, ...counts, changes, isChatExact: chats.isExact, days: days.value }, false);
  };
