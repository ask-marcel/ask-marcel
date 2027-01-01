import type { Backup, BackupFile, LeftOut } from '../domain/backup-file.ts';
import { backupZipOf, readBackup, textIn } from '../domain/backup-file.ts';
import type { BackupPart } from '../domain/backup-list.ts';
import { partOf } from '../domain/backup-list.ts';
import { backupName, isBackupName } from '../domain/backup-name.ts';
import { cloudOf } from '../domain/cloud-folder.ts';
import type { Item } from '../domain/items.ts';
import { itemsFaultOf, parseItemBook } from '../domain/items.ts';
import { keyLineOf } from '../domain/key-line.ts';
import { candidatesOf, commandOfPlugin } from '../domain/plugin-approval.ts';
import { fromWorkspace } from '../domain/plugin-outputs.ts';
import { parsePlugin } from '../domain/plugin.ts';
import type { Result } from '../domain/result.ts';
import { ok } from '../domain/result.ts';
import { localOf } from '../domain/zone-time.ts';
import type { BackupPlaces } from './backup-parts.ts';
import { backupPartsOf, stopBackup } from './backup-parts.ts';
import { zoneOf } from './plan-inputs.ts';
import type { Clock } from './ports/clock.ts';
import type { Files } from './ports/files.ts';
import type { FolderMove } from './ports/folder-move.ts';
import type { Logger } from './ports/logger.ts';
import type { StepError } from './ports/step-error.ts';
import { storeSettingsPath } from './store-settings.ts';

export type BackupDeps = BackupPlaces & {
  readonly files: Files;
  readonly folders: FolderMove;
  readonly clock: Clock;
  readonly logger: Logger;
  readonly store: string;
  // The version of this program.
  readonly program: string;
  readonly computerZone: string;
  // The folders that Windows names for OneDrive.
  readonly oneDrives: ReadonlyArray<string>;
};

// `to`: the folder for the zip; with none, `backups` in the work folder. `cloudOk`: the owner said yes to a folder that a cloud copies.
export type BackupOptions = { readonly to?: string; readonly cloudOk: boolean };

// What a backup holds, for the owner: counts, and never a text of an item.
export type BackupContent = {
  readonly items: { readonly all: number; readonly open: number } | null;
  // Why the item file cannot be read. It is in the backup as it is.
  readonly itemsUnread?: string;
  // The numbers of the items with a text that looks like a key.
  readonly itemsWithKey?: ReadonlyArray<number>;
  readonly memoryFiles: number;
  readonly plugins: number;
  readonly pluginsOff: number;
  // The week plan with "Your notes".
  readonly plan: string | null;
};
// `programs`: what a plugin starts, and what is not in the backup.
export type PluginPrograms = { readonly plugin: string; readonly files: ReadonlyArray<string> };
export type BackupMade = BackupContent & {
  readonly made: true;
  readonly file: string;
  readonly bytes: number;
  // The zip has no password, and with this field a program copies it to a cloud.
  readonly cloud?: string;
  readonly leftOut: ReadonlyArray<LeftOut>;
  readonly programs: ReadonlyArray<PluginPrograms>;
  // How many backups are in the folder, from ten on.
  readonly backupsThere?: number;
};
// Nothing was written: the owner says first if the zip may go into this cloud.
export type BackupAsks = { readonly made: false; readonly ask: 'cloud'; readonly cloud: string; readonly folder: string };
export type MakeBackup = (options: BackupOptions) => Promise<Result<BackupMade | BackupAsks, StepError>>;

const [MANY_BACKUPS, MOST_TURNS] = [10, 100];
const NOTHING_MADE = 'No backup was made';

const hasKey = ({ title, who, why }: Item): boolean => keyLineOf([title, who, why].join('\n')) !== undefined;

const itemsIn = (file: BackupFile | undefined): Pick<BackupContent, 'items' | 'itemsUnread' | 'itemsWithKey'> => {
  if (file === undefined) return { items: null };
  // A file that is no text is not in a backup.
  const text = new TextDecoder().decode(file.data);
  const book = parseItemBook(text);
  if (!book.ok) return { items: null, itemsUnread: itemsFaultOf(text) ?? book.error.message };
  const { items } = book.value;
  const withKey = items.filter((item) => hasKey(item)).map(({ id }) => id);
  return { items: { all: items.length, open: items.filter(({ state }) => state === 'open').length }, ...(withKey.length > 0 && { itemsWithKey: withKey }) };
};

export const contentOf = (files: ReadonlyArray<BackupFile>): BackupContent => {
  const inPart = (part: BackupPart): ReadonlyArray<BackupFile> => files.filter(({ path }) => partOf(path) === part);
  return {
    ...itemsIn(inPart('items')[0]),
    memoryFiles: inPart('memory').length,
    plugins: inPart('plugins').length,
    pluginsOff: inPart('plugins-off').length,
    plan: inPart('plan')[0]?.path ?? null,
  };
};

const programsOfOne = async ({ folders, workspace }: BackupDeps, { path, data }: BackupFile): Promise<PluginPrograms | undefined> => {
  const plugin = parsePlugin(path.slice('plugins/'.length), textIn(data) ?? '');
  if (!plugin.ok) return undefined;
  const command = commandOfPlugin(plugin.value);
  if (command === null) return undefined;
  const named = candidatesOf(command);
  const kinds = await Promise.all(named.map(async (one) => folders.kindOf(fromWorkspace(one, workspace))));
  const isFile = (kind: (typeof kinds)[number] | undefined): boolean => kind?.ok === true && kind.value === 'file';
  const files = named.filter((_, at) => isFile(kinds[at]));
  return files.length === 0 ? undefined : { plugin: plugin.value.name, files };
};

const programsOf = async (deps: BackupDeps, files: ReadonlyArray<BackupFile>): Promise<ReadonlyArray<PluginPrograms>> => {
  const plugins = files.filter(({ path }) => partOf(path) === 'plugins');
  const programs = await Promise.all(plugins.map(async (file) => programsOfOne(deps, file)));
  return programs.filter((one) => one !== undefined);
};

type Place = { readonly folder: string; readonly cloud: string | undefined };

// The folder that the owner names must be there: a stick that is not plugged in, or a name with a mistake, must not become a new folder.
export const backupPlace = async (deps: Pick<BackupDeps, 'plain' | 'workspace' | 'oneDrives'>, to: string | undefined): Promise<Result<Place, StepError>> => {
  const real = await deps.plain.realOf(to ?? deps.workspace);
  if (!real.ok) return stopBackup(real.error.kind, `there is no folder ${to ?? deps.workspace}: ${real.error.message}. ${NOTHING_MADE}`);
  const folder = to ?? `${deps.workspace}/backups`;
  // `backups` can be a link itself.
  const own = await deps.plain.realOf(folder);
  return ok({ folder, cloud: cloudOf([folder, real.value, ...(own.ok ? [own.value] : [])], deps.oneDrives) });
};

// Is the file on the disk the backup that was meant? Each file is compared, by its bytes.
const checkPart = async ({ plain }: BackupDeps, part: string, zip: Uint8Array, files: Backup['files']): Promise<string | undefined> => {
  const back = await plain.read(part, zip.length);
  if (!back.ok) return back.error.message;
  const read = readBackup(back.value);
  if (!read.ok) return read.error;
  return Bun.deepEquals(read.value.files, files) ? undefined : 'the files in the zip are not the ones of the work folder';
};

// `next`: this name is taken.
type Turn = Result<'made' | 'next', StepError>;

const failedPart = async ({ files }: BackupDeps, part: string, cause: string, message: string): Promise<Turn> => {
  const removed = await files.remove(part);
  const rest = removed.ok ? '' : ` The unfinished file ${part} is still there: delete it`;
  return stopBackup(cause, `${message}. ${NOTHING_MADE}.${rest}`);
};

// The zip gets its name only when it is whole. Who makes the `.part` has the name, so two starts never write one zip.
const writeZip = async (deps: BackupDeps, file: string, zip: Uint8Array, files: Backup['files']): Promise<Turn> => {
  const part = `${file}.part`;
  const created = await deps.plain.create(part, zip);
  if (!created.ok && created.error.kind === 'taken') return ok('next');
  if (!created.ok)
    return stopBackup(created.error.kind, `cannot write ${file}: ${created.error.kind === 'disk-full' ? 'the disk is full' : created.error.message}. ${NOTHING_MADE}`);
  const wrong = await checkPart(deps, part, zip, files);
  if (wrong !== undefined) return failedPart(deps, part, 'not-the-same', `the zip was read again and is not right: ${wrong}`);
  const renamed = await deps.folders.rename(part, file);
  if (renamed.ok) return ok('made');
  if (renamed.error.kind !== 'taken') return failedPart(deps, part, renamed.error.kind, `cannot write ${file}: ${renamed.error.message}`);
  await deps.files.remove(part);
  return ok('next');
};

const writeNamed = async (deps: BackupDeps, folder: string, zip: Uint8Array, files: Backup['files'], now: Date): Promise<Result<string, StepError>> => {
  const storeConfig = await storeSettingsPath(deps.files, deps.store);
  const { zone } = await zoneOf(deps.files, { profile: `${deps.home}/memory/profile.md`, storeConfig }, deps.computerZone);
  const local = localOf(now.toISOString(), zone);
  for (let turn = 1; turn <= MOST_TURNS; turn += 1) {
    const file = `${folder}/${backupName(local, turn)}`;
    const written = await writeZip(deps, file, zip, files);
    if (!written.ok) return written;
    if (written.value === 'made') return ok(file);
  }
  return stopBackup('taken', `each name for this minute is taken in ${folder}. ${NOTHING_MADE}`);
};

const backupsIn = async ({ plain }: BackupDeps, folder: string): Promise<{ readonly backupsThere?: number }> => {
  const listed = await plain.list(folder);
  const count = listed.ok ? listed.value.filter(({ name }) => isBackupName(name)).length : 0;
  return count >= MANY_BACKUPS ? { backupsThere: count } : {};
};

export const createBackup =
  (deps: BackupDeps): MakeBackup =>
  async ({ to, cloudOk }) => {
    const place = await backupPlace(deps, to);
    if (!place.ok) return place;
    const { folder, cloud } = place.value;
    if (cloud !== undefined && !cloudOk) return ok({ made: false, ask: 'cloud', cloud, folder });
    const parts = await backupPartsOf(deps);
    if (!parts.ok) return parts;
    const { files, leftOut } = parts.value;
    if (files.length === 0) return stopBackup('nothing', `there is nothing to back up in ${deps.workspace}. ${NOTHING_MADE}`);
    const now = deps.clock.now();
    const zip = backupZipOf({ files, leftOut, program: deps.program, at: now });
    if (!zip.ok) return stopBackup('too-large', `${zip.error}. ${NOTHING_MADE}`);
    const file = await writeNamed(deps, folder, zip.value, files, now);
    if (!file.ok) return file;
    const content = contentOf(files);
    deps.logger.info('backup.made', { bytes: zip.value.length, files: files.length, leftOut: leftOut.length });
    const [programs, there] = [await programsOf(deps, files), await backupsIn(deps, folder)];
    return ok({ made: true, file: file.value, bytes: zip.value.length, ...(cloud !== undefined && { cloud }), ...content, leftOut, programs, ...there });
  };
