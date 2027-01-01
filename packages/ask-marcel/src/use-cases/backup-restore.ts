import type { Backup, BackupFile, LeftOut } from '../domain/backup-file.ts';
import { isWholeRecord, MOST_BACKUP_BYTES, readBackup, textIn } from '../domain/backup-file.ts';
import { partOf, TABLE_RECORDS } from '../domain/backup-list.ts';
import { itemsFaultOf, parseItemBook, renderItemBook } from '../domain/items.ts';
import { ANSWERS_FILE, answersText, answersTogether, isWholeAnswers, parseAnswers } from '../domain/new-places.ts';
import { approvalsText, parseApprovals, parseRefusals } from '../domain/plugin-approval.ts';
import type { Result } from '../domain/result.ts';
import { ok } from '../domain/result.ts';
import type { Alone } from './alone.ts';
import { isAtWork } from './alone.ts';
import type { BackupAsks, BackupContent, BackupDeps, BackupMade, MakeBackup } from './backup.ts';
import { backupPlace, contentOf } from './backup.ts';
import type { BackupParts } from './backup-parts.ts';
import { backupPartsOf } from './backup-parts.ts';
import { lastPlanAt, PLAN_WAY_ON, planUnread } from './last-plan.ts';
import { freeNumberAt, itemsFaultAt } from './lost-items.ts';
import { isPlanMade } from './open-plan.ts';
import type { Processes } from './ports/processes.ts';
import type { StepError } from './ports/step-error.ts';
import { freeBase, layAll, layPlan, NOTHING_CHANGED } from './restore-files.ts';
import type { Swap } from './restore-swap.ts';
import { stopRestore, swapFiles } from './restore-swap.ts';

export type RestoreDeps = BackupDeps & {
  readonly processes: Processes;
  readonly pid: number;
  // Nothing else changes the items or the memory while a restore works.
  readonly alone: Alone;
  // The backup of the present data.
  readonly makeBackup: MakeBackup;
};

// `apply`: the owner saw what comes and goes, and said yes. `cloudOk`: the backup of the present data may go into a cloud folder.
export type RestoreOptions = { readonly zip: string; readonly apply: boolean; readonly cloudOk: boolean };

export type BackupSeen = BackupContent & {
  readonly at: string;
  // The version of Ask Marcel that made it.
  readonly program: string;
  readonly days: number;
  // Older than the 14 days that a first run looks at: mail from between them does not come into the plan.
  readonly tooOldForFirstRun: boolean;
  // What was not in this backup when it was made.
  readonly leftOut: ReadonlyArray<LeftOut>;
};
type Changes = {
  // Memory files that are here and not in the zip: they go to the archive.
  readonly memoryOnlyHere: ReadonlyArray<string>;
  // Plugins that are off until the owner says yes to each.
  readonly pluginsToApprove: ReadonlyArray<string>;
  // Plugin files that are here with another text, on or off: this text goes to the archive.
  readonly pluginsReplaced: ReadonlyArray<string>;
  // Tables of the zip with no record of the program: each text in them counts as written by the owner from now on.
  readonly rowsOfOwner: ReadonlyArray<string>;
};
export type RestoreShown = { readonly applied: false; readonly backup: BackupSeen; readonly now: BackupContent; readonly runOpen: boolean; readonly cloud?: string } & Changes;
export type RestoreDone = {
  readonly applied: true;
  readonly backup: BackupSeen;
  // The backup of the data from before, or null when there was none.
  readonly before: Pick<BackupMade, 'file' | 'leftOut'> | null;
  // The files from before, each one, also one with a key. Null: nothing was there.
  readonly archive: string | null;
  // The week plan of the zip, for "Your notes".
  readonly plan: string | null;
} & Changes;
export type Restore = (options: RestoreOptions) => Promise<Result<RestoreShown | RestoreDone | BackupAsks, StepError>>;

const MS_IN_DAY = 86_400_000;
const FIRST_RUN_DAYS = 14;
// The packed form of files that do not get smaller, with their names.
const MOST_ZIP_BYTES = MOST_BACKUP_BYTES * 1.2;
const APPROVALS = 'plugins-approved.json';
// What belongs to the items and the memory from before: the cursor, the open runs, and what the program remembers of two tables.
const OLD_STATE = ['state.json', 'runs', 'collect-last.json', 'open-plan.json', 'pending-run.json'];
// The record that is here now never stays beside a table of the zip: each person who came in since would count as taken out by the owner.
const OLD_TABLE_STATE = TABLE_RECORDS.map(({ record }) => record);

export const readZipAt = async ({ plain }: Pick<RestoreDeps, 'plain'>, zip: string): Promise<Result<Backup, StepError>> => {
  const bytes = await plain.read(zip, MOST_ZIP_BYTES);
  if (!bytes.ok) return stopRestore(bytes.error.kind, `cannot read ${zip}: ${bytes.error.message}. ${NOTHING_CHANGED}`);
  const backup = readBackup(bytes.value);
  if (!backup.ok) return stopRestore('invalid-backup', `${zip}: ${backup.error}. ${NOTHING_CHANGED}`);
  const items = backup.value.files.find(({ path }) => path === 'items.json');
  const fault = items === undefined ? undefined : itemsFaultOf(textIn(items.data) ?? '');
  return fault === undefined ? backup : stopRestore('invalid-backup', `${zip}: the items in it cannot be read: ${fault}. ${NOTHING_CHANGED}`);
};

export const seenOf = ({ at, program, files, leftOut }: Backup, now: Date): BackupSeen => {
  const age = Math.max(0, now.getTime() - Date.parse(at));
  return { at, program, days: Math.floor(age / MS_IN_DAY), tooOldForFirstRun: age > FIRST_RUN_DAYS * MS_IN_DAY, ...contentOf(files), leftOut };
};

export const isRunOpen = async (deps: Omit<RestoreDeps, 'makeBackup' | 'alone'>): Promise<boolean> => (await isPlanMade(deps)) || isAtWork({ ...deps, name: 'writes' });

const nameOf = (path: string): string => path.slice(path.lastIndexOf('/') + 1, -'.md'.length);

type PluginNews = Pick<Changes, 'pluginsToApprove' | 'pluginsReplaced'> & { readonly plugins: ReadonlyArray<BackupFile> };

// The plugin files that are not here with the same bytes. What cannot be read here is replaced too, and never passed over.
const pluginNews = async ({ plain, home }: RestoreDeps, files: ReadonlyArray<BackupFile>): Promise<PluginNews> => {
  const look = async (file: BackupFile): Promise<{ readonly file: BackupFile; readonly here: 'none' | 'same' | 'other' }> => {
    const own = await plain.read(`${home}/${file.path}`, MOST_BACKUP_BYTES);
    if (!own.ok) return { file, here: own.error.kind === 'not-found' ? 'none' : 'other' };
    return { file, here: Buffer.from(own.value).equals(file.data) ? 'same' : 'other' };
  };
  const looked = await Promise.all(files.filter(({ path }) => path.startsWith('plugins')).map(async (file) => look(file)));
  const plugins = looked.filter(({ here }) => here !== 'same').map(({ file }) => file);
  return {
    plugins,
    pluginsToApprove: plugins.filter(({ path }) => partOf(path) === 'plugins').map(({ path }) => nameOf(path)),
    pluginsReplaced: looked.filter(({ here }) => here === 'other').map(({ file }) => file.path),
  };
};

const isMemory = (path: string): boolean => path.startsWith('memory/');
const memoryOnlyHere = ({ files, leftOut }: BackupParts, backup: Backup): ReadonlyArray<string> => {
  const inZip = new Set(backup.files.map(({ path }) => path));
  // With no memory in the zip, the one that is here stays.
  if (backup.files.every(({ path }) => !isMemory(path))) return [];
  return [...files, ...leftOut].map(({ path }) => path).filter((path) => isMemory(path) && !inZip.has(path));
};

const recordsIn = ({ files }: Backup): ReadonlyArray<BackupFile> => files.filter((file) => partOf(file.path) === 'record' && isWholeRecord(file));
const rowsOfOwner = (backup: Backup): ReadonlyArray<string> => {
  const [paths, records] = [backup.files.map(({ path }) => path), recordsIn(backup).map(({ path }) => path)];
  return TABLE_RECORDS.filter(({ table, record }) => paths.includes(table) && !records.includes(record)).map(({ table }) => table);
};

// A yes covers a text that the owner has here now. A plugin that comes from the zip loses it, also when the owner said yes to
// the same text long ago: he can have switched it off since then.
const approvalsAfter = async ({ files, home }: RestoreDeps, names: ReadonlyArray<string>): Promise<Result<ReadonlyArray<BackupFile>, StepError>> => {
  const text = await files.readText(`${home}/${APPROVALS}`);
  if (!text.ok) return text.error.kind === 'not-found' ? ok([]) : stopRestore(text.error.kind, `${text.error.message}. ${NOTHING_CHANGED}`);
  const approvals = parseApprovals(text.value);
  const kept = approvals.filter(({ name }) => !names.includes(name));
  // A no stays: it is for one text only, and the plugin is off with it and without it.
  const answers = approvalsText(kept, parseRefusals(text.value));
  return ok(kept.length === approvals.length ? [] : [{ path: APPROVALS, data: new TextEncoder().encode(answers) }]);
};

// No answer on a new place gets lost: the ones that are here now go into the file of the zip. A damaged file goes to the archive.
const withPresentAnswers = async ({ files, home }: RestoreDeps, coming: ReadonlyArray<BackupFile>): Promise<Result<ReadonlyArray<BackupFile>, StepError>> => {
  const old = coming.find(({ path }) => path === ANSWERS_FILE);
  if (old === undefined) return ok(coming);
  const text = await files.readText(`${home}/${ANSWERS_FILE}`);
  if (!text.ok && text.error.kind !== 'not-found') return stopRestore(text.error.kind, `${text.error.message}. ${NOTHING_CHANGED}`);
  if (!text.ok || !isWholeAnswers(text.value)) return ok(coming);
  const together = answersTogether(parseAnswers(textIn(old.data) ?? ''), parseAnswers(text.value));
  return ok([...coming.filter((file) => file !== old), { path: ANSWERS_FILE, data: new TextEncoder().encode(answersText(together)) }]);
};

// The items of the backup take the place of a file that is damaged or gone. New work must not get a number that the last plan still
// shows for another item, so the next number is over each one that is known. With a good file here, the backup comes as it is.
const withFreeNumbers = async (deps: RestoreDeps, file: BackupFile): Promise<Result<BackupFile, StepError>> => {
  const book = parseItemBook(textIn(file.data) ?? '');
  if (!book.ok || (await itemsFaultAt(deps)) === undefined) return ok(file);
  const plan = await lastPlanAt(deps.files, deps.workspace);
  if (!plan.ok) return stopRestore('plan-unread', `${planUnread(plan.error)}. ${PLAN_WAY_ON}. ${NOTHING_CHANGED}`);
  const nextId = await freeNumberAt(deps);
  return ok(nextId <= book.value.nextId ? file : { ...file, data: new TextEncoder().encode(renderItemBook({ ...book.value, nextId })) });
};

// Each path that changes: the items, the memory as one folder, the plugins one by one, and the old state, which only goes away.
const swapsOf = async ({ folders, home }: RestoreDeps, coming: ReadonlyArray<BackupFile>): Promise<Result<ReadonlyArray<Swap>, StepError>> => {
  const incoming = new Set(coming.map(({ path }) => (isMemory(path) ? 'memory' : path)));
  const swaps: Swap[] = [];
  const paths = new Set([...incoming, ...OLD_STATE, ...(incoming.has('memory') ? OLD_TABLE_STATE : [])]);
  for (const path of paths) {
    const kind = await folders.kindOf(`${home}/${path}`);
    if (!kind.ok) return stopRestore(kind.error.kind, `cannot look at ${home}/${path}: ${kind.error.message}. ${NOTHING_CHANGED}`);
    swaps.push({ path, was: kind.value !== 'none', comes: incoming.has(path) });
  }
  return ok(swaps.filter(({ was, comes }) => was || comes));
};

// The backup of the present data comes first. Only a folder with nothing in it has none.
const backupBefore = async (deps: RestoreDeps): Promise<Result<RestoreDone['before'], StepError>> => {
  const made = await deps.makeBackup({ cloudOk: true });
  if (!made.ok)
    return made.error.cause === 'nothing'
      ? ok(null)
      : stopRestore(made.error.cause, `the present data gets a backup first, and that stopped: ${made.error.message}. ${NOTHING_CHANGED}`);
  return ok(made.value.made ? { file: made.value.file, leftOut: made.value.leftOut } : null);
};

type Change = { readonly coming: ReadonlyArray<BackupFile>; readonly swaps: ReadonlyArray<Swap>; readonly news: Omit<PluginNews, 'plugins'> };

// The file of the items, or none when the backup has none.
const itemsComing = async (deps: RestoreDeps, { files }: Backup): Promise<Result<ReadonlyArray<BackupFile>, StepError>> => {
  const file = files.find(({ path }) => path === 'items.json');
  if (file === undefined) return ok([]);
  const items = await withFreeNumbers(deps, file);
  return items.ok ? ok([items.value]) : items;
};

const changeOf = async (deps: RestoreDeps, backup: Backup, items: ReadonlyArray<BackupFile>): Promise<Result<Change, StepError>> => {
  const { files } = backup;
  const { plugins, ...news } = await pluginNews(deps, files);
  const approvals = await approvalsAfter(deps, news.pluginsToApprove);
  if (!approvals.ok) return approvals;
  const records = await withPresentAnswers(deps, recordsIn(backup));
  if (!records.ok) return records;
  const coming = [...items, ...files.filter(({ path }) => isMemory(path)), ...records.value, ...plugins, ...approvals.value];
  const swaps = await swapsOf(deps, coming);
  return swaps.ok ? ok({ coming, swaps: swaps.value, news }) : swaps;
};

// The new files go to the disk first, beside the old ones. Then all of them change places. Gives the folder of the old ones.
const putBack = async (deps: RestoreDeps, { coming, swaps }: Change): Promise<Result<string | null, StepError>> => {
  const base = await freeBase(deps);
  if (!base.ok) return base;
  const laid = await layAll(deps, base.value, coming);
  if (!laid.ok) return laid;
  const swapped = await swapFiles(deps, { base: base.value, swaps });
  if (!swapped.ok) return swapped;
  return ok(swaps.some(({ was }) => was) ? `${deps.home}/${base.value}` : null);
};

const applyBackup = async (deps: RestoreDeps, backup: Backup): Promise<Result<RestoreDone, StepError>> => {
  if (await isRunOpen(deps))
    return stopRestore('run-open', `a run of Ask Marcel is open in this folder. End it, or wait two hours after its start, then try again. ${NOTHING_CHANGED}`);
  const present = await backupPartsOf(deps);
  if (!present.ok) return present;
  // Before the backup of the present data: a stop here leaves no new zip in the folder of the backups.
  const items = await itemsComing(deps, backup);
  if (!items.ok) return items;
  const before = await backupBefore(deps);
  if (!before.ok) return before;
  const change = await changeOf(deps, backup, items.value);
  if (!change.ok) return change;
  const { files } = backup;
  const plan = await layPlan(
    deps,
    files.find(({ path }) => partOf(path) === 'plan')
  );
  if (!plan.ok) return plan;
  const archive = await putBack(deps, change.value);
  if (!archive.ok) return archive;
  deps.logger.info('backup.restored', { files: files.length, moved: change.value.swaps.length });
  return ok({
    applied: true,
    backup: seenOf(backup, deps.clock.now()),
    before: before.value,
    archive: archive.value,
    plan: plan.value,
    rowsOfOwner: rowsOfOwner(backup),
    memoryOnlyHere: memoryOnlyHere(present.value, backup),
    ...change.value.news,
  });
};

// `backup restore <zip>`: with no `apply`, it shows what is in the zip and what is there now, and changes nothing.
export const createRestore =
  (deps: RestoreDeps): Restore =>
  async ({ zip, apply, cloudOk }) => {
    const backup = await readZipAt(deps, zip);
    if (!backup.ok) return backup;
    const place = await backupPlace(deps, undefined);
    if (!place.ok) return place;
    const { cloud, folder } = place.value;
    if (apply && cloud !== undefined && !cloudOk) return ok({ made: false, ask: 'cloud', cloud, folder });
    if (apply) return deps.alone(async () => applyBackup(deps, backup.value));
    const present = await backupPartsOf(deps);
    if (!present.ok) return present;
    const { pluginsToApprove, pluginsReplaced } = await pluginNews(deps, backup.value.files);
    return ok({
      applied: false,
      backup: seenOf(backup.value, deps.clock.now()),
      now: contentOf(present.value.files),
      runOpen: await isRunOpen(deps),
      ...(cloud !== undefined && { cloud }),
      memoryOnlyHere: memoryOnlyHere(present.value, backup.value),
      pluginsToApprove,
      pluginsReplaced,
      rowsOfOwner: rowsOfOwner(backup.value),
    });
  };
