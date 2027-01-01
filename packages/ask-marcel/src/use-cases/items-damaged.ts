import type { Backup } from '../domain/backup-file.ts';
import { MOST_BACKUP_BYTES, textIn } from '../domain/backup-file.ts';
import type { Item } from '../domain/items.ts';
import { parseItemBook, renderItemBook } from '../domain/items.ts';
import { lookBackText } from '../domain/look-back.ts';
import type { RescuedItems } from '../domain/rescued-items.ts';
import { rescueItems } from '../domain/rescued-items.ts';
import type { Result } from '../domain/result.ts';
import { err, ok } from '../domain/result.ts';
import type { BackupSeen, RestoreDeps } from './backup-restore.ts';
import { isRunOpen, readZipAt, seenOf } from './backup-restore.ts';
import { itemsPath, notAFile, readItemBook } from './items.ts';
import { lastPlanAt, PLAN_WAY_ON, planUnread } from './last-plan.ts';
import { lostItemsAt, numberAfterTraces } from './lost-items.ts';
import { lookBackPath } from './look-back.ts';
import type { FilesError } from './ports/files.ts';
import type { StepError } from './ports/step-error.ts';
import { lay, NOTHING_CHANGED, TURNS } from './restore-files.ts';

// `items --damaged`: the way on when `items.json` cannot be read. It keeps each item that is whole. The damaged file stays, under a new
// name in the same folder. First the copy, then the mark for the look back, then the new list in one step: a stop between two of them
// leaves the damaged file, and the next start begins again. When the file is not there any more, the list of the last run takes its place.

export type DamagedDeps = Omit<RestoreDeps, 'makeBackup'>;

type Counts = { readonly all: number; readonly open: number };
type Seen = {
  readonly file: string;
  // Why the file cannot be read.
  readonly damaged: string;
  readonly readable: Counts;
  // So many items at most are lost. With `lostAtLeast`, it can be more.
  readonly lost: number;
  readonly lostAtLeast: boolean;
  // Two different items had one number: the older one has a new number.
  readonly renumbered: RescuedItems['renumbered'];
  // Only when the file is not there: the list of the last run, which `readable` counts, and the last plan. Null: there is none.
  readonly lastList?: { readonly file: string; readonly at: string } | null;
  readonly lastPlan?: string | null;
};
// The newest backup with an item in it.
type FoundBackup = { readonly file: string; readonly at: string; readonly days: number; readonly items: Counts };
// `isLater`: another try can read it, so nothing is changed before.
type UnreadBackup = { readonly file: string; readonly reason: string; readonly isLater: boolean };
type Backups = { readonly backup: FoundBackup | null; readonly backupsUnread: ReadonlyArray<UnreadBackup>; readonly book: ReadonlyArray<Item> };

// `advice`: the choice to recommend. `backup`: nothing can be read, or it has each item that can still be read and nothing was written
// after it. `newerPlan`: the last plan, when it is newer than the backup, or when its time is not known.
type Advice = { readonly advice: 'keep' | 'backup'; readonly newerPlan?: string };
export type DamagedShown = Seen & Omit<Backups, 'book'> & Advice & { readonly applied: false; readonly runOpen: boolean };
export type DamagedDone = Seen & {
  readonly applied: true;
  // The damaged file under its new name. Null: there was no file.
  readonly kept: string | null;
  // Only when something was lost: the next runs look at the last 14 days of mail again, until one made its plan.
  readonly lookBack: boolean;
};
export type ItemsDamaged = (apply: boolean) => Promise<Result<DamagedShown | DamagedDone, StepError>>;

const stop = (cause: string, message: string): Result<never, StepError> => err({ step: 'items', cause, message: `${message}. ${NOTHING_CHANGED}` });

const countsOf = (items: ReadonlyArray<Item>): Counts => ({ all: items.length, open: items.filter(({ state }) => state === 'open').length });

// `data`: the damaged file, when there is one.
type Damage = { readonly seen: Seen; readonly data: Uint8Array | undefined; readonly rescued: RescuedItems };

// New work, and an item with a new number, get no number that the last plan, a list of a run or the newest backup still shows for other
// work. A plan that is there and cannot be read stops the repair: its numbers are not known.
const freeOf = async (deps: DamagedDeps, { book }: Backups): Promise<Result<number, StepError>> => {
  const plan = await lastPlanAt(deps.files, deps.workspace);
  if (!plan.ok) return stop('plan-unread', `${planUnread(plan.error)}. ${PLAN_WAY_ON}`);
  return ok(Math.max(await numberAfterTraces(deps), ...book.map(({ id }) => id + 1)));
};

// The list of a run has only the open items, and it is older than the last changes: something is lost in any case.
const missingOf = async (deps: DamagedDeps, file: string, backups: Backups): Promise<Result<Damage, StepError>> => {
  const free = await freeOf(deps, backups);
  if (!free.ok) return free;
  const lost = await lostItemsAt(deps);
  if (lost === undefined) return stop('no-items', `there is no file ${file}: no open work was written in this folder yet`);
  const { reason, lastList, plan = null, highest } = lost;
  const rescued = { ...rescueItems(lastList?.text ?? '', highest + 1, free.value), isAtLeast: true };
  const places = { lastList: lastList === undefined ? null : { file: lastList.file, at: lastList.at }, lastPlan: plan };
  const seen = { file, damaged: reason, readable: countsOf(rescued.items), lost: rescued.lost, lostAtLeast: true, renumbered: rescued.renumbered, ...places };
  return ok({ seen, data: undefined, rescued });
};

const damageOf = async (deps: DamagedDeps, backups: Backups): Promise<Result<Damage, StepError>> => {
  const { files, folders, plain, home } = deps;
  const file = itemsPath(home);
  const kind = await folders.kindOf(file);
  if (!kind.ok) return stop(kind.error.kind, `cannot look at ${file}: ${kind.error.message}`);
  if (kind.value === 'none') return missingOf(deps, file, backups);
  if (kind.value === 'folder') return stop('not-a-file', notAFile(file));
  const book = await readItemBook(files, home);
  if (book.ok) return stop('not-damaged', `the open work in ${file} can be read, so there is nothing to repair`);
  // A file that the computer does not give is not damaged.
  if (book.error.cause !== 'invalid-items') return stop(book.error.cause, `cannot read ${file}: ${book.error.message}`);
  const data = await plain.read(file, MOST_BACKUP_BYTES);
  if (!data.ok) return stop(data.error.kind, `cannot read ${file}: ${data.error.message}`);
  const free = await freeOf(deps, backups);
  if (!free.ok) return free;
  const rescued = rescueItems(new TextDecoder().decode(data.value), 1, free.value);
  const { items, lost, isAtLeast, renumbered } = rescued;
  return ok({ seen: { file, damaged: book.error.message, readable: countsOf(items), lost, lostAtLeast: isAtLeast, renumbered }, data: data.value, rescued });
};

// These say what the file is. Each other failure can be over at the next try.
const FOR_GOOD: ReadonlySet<string> = new Set(['invalid-backup', 'not-plain', 'too-large']);
const wordsOf = ({ message }: StepError): string => message.replace(`. ${NOTHING_CHANGED}`, '');

const itemsOf = ({ files }: Backup): ReadonlyArray<Item> => {
  const book = files.filter(({ path }) => path === 'items.json').map(({ data }) => parseItemBook(textIn(data) ?? ''))[0];
  return book?.ok ? book.value.items : [];
};

type Looked = { readonly file: string; readonly zip: Result<Backup, StepError> };
const foundIn = ({ file, zip }: Looked, now: Date): ReadonlyArray<FoundBackup> => {
  const seen: BackupSeen | undefined = zip.ok ? seenOf(zip.value, now) : undefined;
  return seen?.items == null || seen.items.all === 0 ? [] : [{ file, at: seen.at, days: seen.days, items: seen.items }];
};
const unreadIn = ({ file, zip }: Looked): ReadonlyArray<UnreadBackup> =>
  // One that went away after the list is no backup any more.
  zip.ok || zip.error.cause === 'not-found' ? [] : [{ file, reason: wordsOf(zip.error), isLater: !FOR_GOOD.has(zip.error.cause) }];

const backupsOf = async (deps: DamagedDeps): Promise<Backups> => {
  const folder = `${deps.workspace}/backups`;
  // The folder can be a link of the owner to another disk.
  const real = await deps.plain.realOf(folder);
  const listed = await deps.plain.list(real.ok ? real.value : folder);
  if (!listed.ok) return { backup: null, backupsUnread: listed.error.kind === 'not-found' ? [] : [{ file: folder, reason: listed.error.message, isLater: true }], book: [] };
  const looked: Looked[] = [];
  const zips = listed.value.filter(({ name }) => /\.zip$/i.test(name));
  for (const { name } of zips) looked.push({ file: `${folder}/${name}`, zip: await readZipAt(deps, `${folder}/${name}`) });
  const found = looked.flatMap((one) => foundIn(one, deps.clock.now())).toSorted((one, other) => other.at.localeCompare(one.at));
  const best = looked.filter(({ file }) => file === found[0]?.file).flatMap(({ zip }) => (zip.ok ? itemsOf(zip.value) : []));
  return { backup: found[0] ?? null, backupsUnread: looked.flatMap((one) => unreadIn(one)), book: best };
};

const keepDamaged = async (deps: DamagedDeps, data: Uint8Array): Promise<Result<string, StepError>> => {
  const start = `${deps.home}/items-damaged-${deps.clock.now().toISOString().slice(0, 19).replaceAll(':', '-')}`;
  for (const turn of TURNS) {
    const kept = `${start}${turn}.json`;
    const laid = await lay(deps, kept, data);
    if (laid.ok) return ok(kept);
    if (laid.error.cause === 'disk-full') return stop('disk-full', `cannot write ${kept}: ${FULL}`);
    if (laid.error.cause !== 'taken') return stop(laid.error.cause, wordsOf(laid.error));
  }
  return stop('taken', `each new name for the damaged file is taken in ${deps.home}`);
};

const isFull = ({ message }: { readonly message: string }): boolean => /ENOSPC|EDQUOT|no space left|disk quota|disk is full/i.test(message);
const FULL = 'the disk is full. Make room on it, then start the same command again';
const notWritten = (file: string, error: FilesError): Result<never, StepError> =>
  isFull(error) ? stop('disk-full', `cannot write ${file}: ${FULL}`) : stop(error.kind, `cannot write ${file}: ${error.message}`);

// The mark and the list, or none of them: after a failure the damaged file is at its place, and the copy and the mark of this start go.
const writeList = async (deps: DamagedDeps, { items, nextId }: RescuedItems, kept: string | null, isLost: boolean): Promise<Result<true, StepError>> => {
  const { files, home, clock } = deps;
  const mark = lookBackPath(home);
  const before = await files.readText(mark);
  const marked = isLost ? await files.writeText(mark, lookBackText({ at: clock.now().toISOString(), kept: kept ?? '' })) : ok(true as const);
  const written = marked.ok ? await files.writeText(itemsPath(home), renderItemBook({ nextId, items })) : marked;
  if (written.ok) return written;
  if (kept !== null) await files.remove(kept);
  // The mark of an earlier loss stays as it was.
  if (isLost) await (before.ok ? files.writeText(mark, before.value) : files.remove(mark));
  return notWritten(marked.ok ? itemsPath(home) : mark, written.error);
};

const keepReadable = async (deps: DamagedDeps): Promise<Result<DamagedDone, StepError>> => {
  // Read again under the lock: another start can have put a good file there.
  const backups = await backupsOf(deps);
  const damage = await damageOf(deps, backups);
  if (!damage.ok) return damage;
  if (await isRunOpen(deps)) return stop('run-open', 'a run of Ask Marcel is open in this folder. End it, or wait two hours after its start, then try again');
  const waits = backups.backupsUnread.filter(({ isLater }) => isLater);
  if (waits.length > 0) {
    const names = waits.map(({ file, reason }) => `${file} (${reason})`).join(', ');
    return stop('backup-unread', `a backup cannot be read now: ${names}. Try again, or move it out of ${deps.workspace}/backups`);
  }
  const { seen, data, rescued } = damage.value;
  const kept = data === undefined ? ok(null) : await keepDamaged(deps, data);
  if (!kept.ok) return kept;
  const lookBack = rescued.lost > 0 || rescued.isAtLeast;
  const written = await writeList(deps, rescued, kept.value, lookBack);
  if (!written.ok) return written;
  deps.logger.info('items.rescued', { readable: seen.readable.all, lost: seen.lost, renumbered: seen.renumbered.length, lookBack });
  return ok({ applied: true, ...seen, kept: kept.value, lookBack });
};

// The time of the last change in ms, or NaN when the disk does not give it: then nothing counts as older or newer.
const changedAt = async ({ folders }: DamagedDeps, path: string): Promise<number> => {
  const changed = await folders.modifiedAt(path);
  return changed.ok ? Date.parse(changed.value) : Number.NaN;
};

// The last plan, when it is newer than a backup made at this time, or when its time is not known.
const newerPlanAt = async (deps: DamagedDeps, made: number): Promise<string | undefined> => {
  const plan = await lastPlanAt(deps.files, deps.workspace);
  if (!plan.ok || plan.value === undefined) return undefined;
  const { path } = plan.value;
  const isOlder = (await changedAt(deps, path)) <= made;
  return isOlder ? undefined : path;
};

const isComplete = async (deps: DamagedDeps, { seen, rescued }: Damage, book: ReadonlyArray<Item>, made: number): Promise<boolean> => {
  const versions = new Map(book.map(({ id, updated }) => [id, updated]));
  const changed = seen.lastList == null ? await changedAt(deps, seen.file) : Date.parse(seen.lastList.at);
  return made >= changed && rescued.items.every(({ id, updated }) => (versions.get(id) ?? '') >= updated);
};

const adviceOf = async (deps: DamagedDeps, damage: Damage, { backup, book }: Backups): Promise<Advice> => {
  if (backup === null) return { advice: 'keep' };
  const made = Date.parse(backup.at);
  const newerPlan = await newerPlanAt(deps, made);
  // An old backup is more than an empty list. An empty list of the last run is another thing: all its work was closed.
  const isNothingLeft = damage.rescued.items.length === 0 && damage.seen.lastList == null;
  const isBackup = isNothingLeft || (newerPlan === undefined && (await isComplete(deps, damage, book, made)));
  return { advice: isBackup ? 'backup' : 'keep', ...(newerPlan !== undefined && { newerPlan }) };
};

const look = async (deps: DamagedDeps): Promise<Result<DamagedShown, StepError>> => {
  const backups = await backupsOf(deps);
  const damage = await damageOf(deps, backups);
  if (!damage.ok) return damage;
  const { backup, backupsUnread } = backups;
  const advice = await adviceOf(deps, damage.value, backups);
  return ok({ applied: false, ...damage.value.seen, backup, backupsUnread, ...advice, runOpen: await isRunOpen(deps) });
};

// With no `apply`, it shows what is wrong and what can still be read, and changes nothing.
export const createItemsDamaged =
  (deps: DamagedDeps): ItemsDamaged =>
  async (apply) => {
    if (!apply) return look(deps);
    const done = await deps.alone(async () => keepReadable(deps));
    if (done.ok) return done;
    // Also the lock needs room. Its step is the one of a restore.
    return done.error.step !== 'items' && isFull(done.error) ? stop('disk-full', `cannot begin: ${FULL}`) : err({ ...done.error, step: 'items' });
  };
