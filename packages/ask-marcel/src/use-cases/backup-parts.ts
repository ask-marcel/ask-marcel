import type { BackupFile, LeftOut } from '../domain/backup-file.ts';
import { isWholeRecord, MOST_BACKUP_BYTES, textIn } from '../domain/backup-file.ts';
import { isMonthFolder, partOf, RECORDS, recordsAlone, sameNameKey } from '../domain/backup-list.ts';
import { keyLineOf } from '../domain/key-line.ts';
import { previousPlanName } from '../domain/plan-file.ts';
import type { Result } from '../domain/result.ts';
import { err, ok } from '../domain/result.ts';
import type { PlainEntry, PlainFiles, PlainFilesError } from './ports/plain-files.ts';
import type { StepError } from './ports/step-error.ts';

// The files of a work folder that a backup takes: only what the fixed list names, only plain files, and no file with a line that
// looks like a key. Each other file in the folders of the list is named.

export type BackupPlaces = { readonly plain: PlainFiles; readonly workspace: string; readonly home: string };
export type BackupParts = { readonly files: ReadonlyArray<BackupFile>; readonly leftOut: ReadonlyArray<LeftOut> };

type Found = { readonly path: string; readonly from: string; readonly kind: PlainEntry['kind']; readonly size: number };
type Entries = Result<ReadonlyArray<Found>, StepError>;

const STEP = 'backup';
const [MB, LARGEST] = [1024 * 1024, 3];
// Later than each week of a plan.
const NO_END = '9999-12-31';

export const stopBackup = (cause: string, message: string): Result<never, StepError> => err({ step: STEP, cause, message });
const stopped = ({ kind, message }: PlainFilesError): Result<never, StepError> => stopBackup(kind, `${message}. No backup was made`);

// A folder that is not there has no files.
const foundIn = async (plain: PlainFiles, folder: string, inZip: string): Promise<Entries> => {
  const listed = await plain.list(folder);
  if (!listed.ok) return listed.error.kind === 'not-found' ? ok([]) : stopped(listed.error);
  return ok(listed.value.map(({ name, kind, size }) => ({ path: `${inZip}${name}`, from: `${folder}/${name}`, kind, size })));
};

const allOf = async (reads: ReadonlyArray<Promise<Entries>>): Promise<Entries> => {
  const read = await Promise.all(reads);
  const failed = read.find((one) => !one.ok);
  return failed ?? ok(read.flatMap((one) => (one.ok ? one.value : [])));
};

const monthOf = (path: string): boolean => isMonthFolder(path.slice('memory/archive/'.length));

// What lies in a folder of the list, and in the months of `memory/archive`. A folder that is a link is one entry, and nobody looks behind it.
const foundBelow = async (plain: PlainFiles, { path, from, kind }: Found): Promise<Entries> => {
  if (kind !== 'folder') return ok([{ path, from, kind, size: 0 }]);
  const inside = await foundIn(plain, from, `${path}/`);
  if (!inside.ok) return inside;
  const isDeeper = (one: Found): boolean => one.path === 'memory/archive' || (path === 'memory/archive' && monthOf(one.path));
  const deeper = await allOf(inside.value.filter((one) => isDeeper(one)).map(async (one) => foundBelow(plain, one)));
  return deeper.ok ? ok([...inside.value.filter((one) => !isDeeper(one)), ...deeper.value]) : deeper;
};

const FOLDERS: ReadonlySet<string> = new Set(['memory', 'plugins', 'plugins-off']);

const candidatesIn = async ({ plain, workspace, home }: BackupPlaces): Promise<Entries> => {
  const [inHome, inWork] = [await foundIn(plain, home, ''), await foundIn(plain, workspace, '')];
  if (!inHome.ok) return inHome;
  if (!inWork.ok) return inWork;
  const plan = previousPlanName(
    inWork.value.map(({ path }) => path),
    NO_END
  );
  const below = await allOf(inHome.value.filter(({ path }) => FOLDERS.has(path)).map(async (folder) => foundBelow(plain, folder)));
  if (!below.ok) return below;
  const found = [...inHome.value.filter(({ path }) => path === 'items.json' || RECORDS.includes(path)), ...below.value, ...inWork.value.filter(({ path }) => path === plan)];
  // In a fixed order, by UTF-16 code unit.
  return ok(found.toSorted((one, other) => Number(one.path > other.path) - Number(one.path < other.path)));
};

const sizeText = (bytes: number): string => `${(bytes / MB).toFixed(1)} MB`;

const tooLarge = (found: ReadonlyArray<Found>, total: number): Result<never, StepError> => {
  const largest = found.toSorted((one, other) => other.size - one.size).slice(0, LARGEST);
  const names = largest.map(({ path, size }) => `${path} (${sizeText(size)})`).join(', ');
  return stopBackup('too-large', `the files have ${sizeText(total)}, and a backup takes ${sizeText(MOST_BACKUP_BYTES)} at most. The largest: ${names}. No backup was made`);
};

const nameReason = ({ path, kind }: Found, seen: ReadonlySet<string> = new Set()): LeftOut | undefined => {
  if (kind === 'link') return { path, why: 'link' };
  if (kind !== 'file' || partOf(path) === undefined) return { path, why: 'not-in-list' };
  return seen.has(sameNameKey(path)) ? { path, why: 'same-name' } : undefined;
};

// The items are the reason for a backup, so they go in with a key too, and the answer names the item (`backup.ts`).
const textReason = ({ path }: Found, data: Uint8Array): LeftOut | undefined => {
  const text = textIn(data);
  if (text === undefined) return { path, why: 'no-text' };
  const line = path === 'items.json' ? undefined : keyLineOf(text);
  if (line !== undefined) return { path, why: 'key', line };
  return RECORDS.includes(path) && !isWholeRecord({ path, data }) ? { path, why: 'damaged' } : undefined;
};

type Taken = BackupFile | LeftOut;
const isLeftOut = (one: Taken): one is LeftOut => 'why' in one;

// A file that cannot be read stops all: a backup with a hole that nobody sees is worse than none.
const takeFile = async (plain: PlainFiles, one: Found, seen: ReadonlySet<string>): Promise<Result<Taken, StepError>> => {
  const wrongName = nameReason(one, seen);
  if (wrongName !== undefined) return ok(wrongName);
  const read = await plain.read(one.from, MOST_BACKUP_BYTES);
  return read.ok ? ok(textReason(one, read.value) ?? { path: one.path, data: read.value }) : stopped(read.error);
};

const partsOnce = async (places: BackupPlaces): Promise<Result<BackupParts, StepError>> => {
  const found = await candidatesIn(places);
  if (!found.ok) return found;
  const named = found.value.filter((one) => nameReason(one) === undefined);
  const total = named.reduce((sum, { size }) => sum + size, 0);
  if (total > MOST_BACKUP_BYTES) return tooLarge(named, total);
  const parts: { readonly files: BackupFile[]; readonly leftOut: LeftOut[] } = { files: [], leftOut: [] };
  const seen = new Set<string>();
  for (const one of found.value) {
    const taken = await takeFile(places.plain, one, seen);
    if (!taken.ok) return taken;
    if (isLeftOut(taken.value)) parts.leftOut.push(taken.value);
    else {
      parts.files.push(taken.value);
      seen.add(sameNameKey(one.path));
    }
  }
  return ok(parts);
};

// The records as they are now: their bytes, or why they cannot be read.
const recordsNow = async ({ plain, home }: BackupPlaces): Promise<ReadonlyArray<string>> => {
  const reads = await Promise.all(RECORDS.map(async (record) => plain.read(`${home}/${record}`, MOST_BACKUP_BYTES)));
  return reads.map((read) => (read.ok ? `is ${Buffer.from(read.value).toString('base64')}` : read.error.kind));
};

const withoutRecords = ({ files, leftOut }: BackupParts, records: ReadonlyArray<string>, why: 'no-table' | 'changed'): BackupParts => {
  const out = files.filter(({ path }) => records.includes(path));
  return { files: files.filter((file) => !out.includes(file)), leftOut: [...leftOut, ...out.map(({ path }) => ({ path, why }))] };
};

const TRIES = 3;

// The program writes a record, then its table, then the record again. With the same record before and after all reads, the
// table in between belongs to it. A change of the owner in the table is what the record is there to see.
export const backupPartsOf = async (places: BackupPlaces): Promise<Result<BackupParts, StepError>> => {
  let before = await recordsNow(places);
  for (let tries = 1; ; tries += 1) {
    const parts = await partsOnce(places);
    if (!parts.ok) return parts;
    const after = await recordsNow(places);
    const changed = RECORDS.filter((_record, at) => before[at] !== after[at]);
    if (tries === TRIES || changed.length === 0) {
      const kept = withoutRecords(parts.value, changed, 'changed');
      const paths = kept.files.map(({ path }) => path);
      return ok(withoutRecords(kept, recordsAlone(paths), 'no-table'));
    }
    before = after;
  }
};
