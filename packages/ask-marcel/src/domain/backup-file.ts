import { APART, partOf, recordsAlone, sameNameKey } from './backup-list.ts';
import { parseApart } from './apart-file.ts';
import type { Result } from './result.ts';
import { err, ok } from './result.ts';
import { parseBookFile } from './row-book-file.ts';
import { isTime } from './run-state.ts';
import { ANSWERS_FILE, isWholeAnswers } from './new-places.ts';
import { jsonFieldsOf } from './utilities/json-fields.ts';
import { plainText } from './utilities/plain-text.ts';
import { FOREIGN_ZIP, readZip } from './zip-read.ts';
import { zipOf } from './zip-write.ts';

// The file of a backup: a zip with `backup.json` first, the list of its files with the size and the SHA-256 of each one.
// `path`: as `backup-list.ts` has it.
export type BackupFile = { readonly path: string; readonly data: Uint8Array };

// Why a file of these folders is not in the backup. `no-table`: a record of the program whose table is not in it. `damaged`: a
// record that the program cannot read. `changed`: a record that changed at each look. `line`: where the key is; the text of the line is never said.
export const LEFT_OUT = ['key', 'link', 'no-text', 'not-in-list', 'same-name', 'no-table', 'damaged', 'changed'] as const;
export type LeftOut = { readonly path: string; readonly why: (typeof LEFT_OUT)[number]; readonly line?: number };

// `program`: the version of Ask Marcel that made it.
export type Backup = { readonly at: string; readonly program: string; readonly files: ReadonlyArray<BackupFile>; readonly leftOut: ReadonlyArray<LeftOut> };

// All files together, not packed.
export const MOST_BACKUP_BYTES = 50 * 1024 * 1024;
const LIST_BYTES = 10 * 1024 * 1024;
const LIST = 'backup.json';
const VERSION = 1;
const LONGEST_PATH = 200;

const UTF8 = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true });

// The text of a file, or undefined for one that nobody can read as a text. UTF-16 is full of zero bytes.
export const textIn = (data: Uint8Array): string | undefined => {
  try {
    const text = UTF8.decode(data);
    return text.includes('\0') ? undefined : text;
  } catch {
    return undefined;
  }
};

// Can the program read this record? A damaged one of a table stops each update of that table.
export const isWholeRecord = ({ path, data }: BackupFile): boolean => {
  const text = textIn(data) ?? '';
  if (path === ANSWERS_FILE) return isWholeAnswers(text);
  return (path === APART ? parseApart(text) : parseBookFile(text)).ok;
};

const entryOf = ({ path, data }: BackupFile): { readonly path: string; readonly size: number; readonly sha256: string } => ({
  path,
  size: data.length,
  sha256: new Bun.CryptoHasher('sha256').update(data).digest('hex'),
});

export const backupZipOf = (backup: Omit<Backup, 'at'> & { readonly at: Date }): Result<Uint8Array, string> => {
  const { files, leftOut, program, at } = backup;
  const list = { version: VERSION, program, at: at.toISOString(), files: files.map((file) => entryOf(file)), leftOut };
  const first = { name: LIST, data: new TextEncoder().encode(`${JSON.stringify(list, undefined, 2)}\n`) };
  return zipOf([first, ...files.map(({ path, data }) => ({ name: path, data }))], at);
};

const fieldsOf = (value: unknown): Readonly<Record<string, unknown>> => new Object(value) as Readonly<Record<string, unknown>>;

// The zip can come from anybody, and an AI reads the answer: only known words and short names pass.
const leftOutIn = (value: unknown): ReadonlyArray<LeftOut> =>
  (Array.isArray(value) ? value : []).flatMap((one): ReadonlyArray<LeftOut> => {
    const { path, why, line } = fieldsOf(one);
    const known = LEFT_OUT.find((reason) => reason === why);
    if (known === undefined || typeof path !== 'string') return [];
    return [{ path: plainText(path, LONGEST_PATH), why: known, ...(Number.isSafeInteger(line) && { line: Number(line) }) }];
  });

// The same names, in the same order, with the same bytes.
const isAsListed = (files: ReadonlyArray<BackupFile>, list: ReadonlyArray<unknown>): boolean =>
  files.length === list.length &&
  files.every((file, at) => {
    const [own, listed] = [entryOf(file), fieldsOf(list[at])];
    return own.path === listed['path'] && own.size === listed['size'] && own.sha256 === listed['sha256'];
  });

const checkNames = (files: ReadonlyArray<BackupFile>): string | undefined => {
  const parts = files.map(({ path }) => partOf(path));
  if (parts.includes(undefined)) return 'the zip holds a file that no backup has';
  if (recordsAlone(files.map(({ path }) => path)).length > 0) return 'the zip holds what the program remembers of a table, and not the table';
  const isTwice = new Set(files.map(({ path }) => sameNameKey(path))).size < files.length || parts.filter((part) => part === 'plan').length > 1;
  return isTwice ? 'the zip holds one file two times' : undefined;
};

const checkFiles = (files: ReadonlyArray<BackupFile>, list: ReadonlyArray<unknown>): string | undefined => {
  const wrongName = checkNames(files);
  if (wrongName !== undefined) return wrongName;
  if (!isAsListed(files, list)) return 'the files in the zip are not the ones of its list';
  const noText = files.find(({ data }) => textIn(data) === undefined);
  return noText === undefined ? undefined : `${noText.path} in the zip is no text`;
};

const VERSION_FORM = /^\d{1,4}\.\d{1,4}\.\d{1,4}$/;

// What `backup.json` says about the backup, and its list of files, not compared yet.
const listIn = (text: string): Result<Omit<Backup, 'files'> & { readonly list: ReadonlyArray<unknown> }, string> => {
  const { version, program, at, files: list, leftOut } = jsonFieldsOf(text);
  if (typeof version === 'number' && version > VERSION) return err('a newer Ask Marcel made this backup: update Ask Marcel, then try again');
  if (version !== VERSION || !isTime(at) || !Array.isArray(list)) return err(FOREIGN_ZIP);
  const isKnown = typeof program === 'string' && VERSION_FORM.test(program);
  return ok({ at: new Date(at).toISOString(), program: isKnown ? program : 'unknown', leftOut: leftOutIn(leftOut), list });
};

// The backup in the bytes of a zip, each file with its hash compared. One wrong part refuses the whole zip.
export const readBackup = (bytes: Uint8Array): Result<Backup, string> => {
  const zip = readZip(bytes, MOST_BACKUP_BYTES + LIST_BYTES);
  if (!zip.ok) return zip;
  const [first, ...rest] = zip.value;
  if (first?.name !== LIST) return err(FOREIGN_ZIP);
  const read = listIn(textIn(first.data) ?? '');
  if (!read.ok) return read;
  const { list, ...backup } = read.value;
  const files = rest.map(({ name, data }) => ({ path: name, data }));
  const wrong = checkFiles(files, list);
  return wrong === undefined ? ok({ ...backup, files }) : err(wrong);
};
