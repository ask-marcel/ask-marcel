// Bun has no primitive that lists a folder tree with the dates of its files, so `node:fs/promises`
// takes the listing and the dates: the directory carve-out of rule 20. The index is read with Bun.file.
import { readdir, stat } from 'node:fs/promises';
import path from 'node:path';
import type { IndexedMessage, Recipient } from '../domain/message-index.ts';
import type { Result } from '../domain/result.ts';
import { err, ok } from '../domain/result.ts';
import { ownTextOf } from '../domain/thread-note.ts';
import { formatError } from '../domain/utilities/format-error.ts';
import { jsonFieldsOf } from '../domain/utilities/json-fields.ts';
import type { FilesError } from '../use-cases/ports/files.ts';
import type { MessageIndex, Store, StoreFile } from '../use-cases/ports/store.ts';

type Raw = Readonly<Record<string, unknown>>;

const DIRECTIONS: ReadonlySet<unknown> = new Set(['received', 'sent', 'draft']);

const textOf = (raw: Raw, field: string): string => (typeof raw[field] === 'string' ? raw[field] : '');

const keyOf = (raw: Raw): string => textOf(raw, 'internet_message_id') || textOf(raw, 'message_id');

// The people of one field: the names and the addresses are two lists in the same order.
const peopleIn = (raw: Raw, field: Recipient['field']): ReadonlyArray<Recipient> | undefined => {
  const [names, addresses] = [raw[field], raw[`${field}_emails`]];
  if (!Array.isArray(names) || !Array.isArray(addresses) || names.length !== addresses.length) return undefined;
  return addresses.map((address, at) => ({ field, address: String(address), name: String(names[at]) }));
};

const recipientsOf = (raw: Raw): ReadonlyArray<Recipient> | undefined => {
  const [to, cc] = [peopleIn(raw, 'to'), peopleIn(raw, 'cc')];
  return to === undefined || cc === undefined ? undefined : [...to, ...cc];
};

// A line of ask-marcel-office-sync's `messages.jsonl` (see `MessageRow` in ask-marcel-office-sync `src/domain/mail-meta.ts`).
const toMessage = (raw: Raw): IndexedMessage | undefined => {
  if (keyOf(raw) === '' || textOf(raw, 'utc') === '' || !DIRECTIONS.has(raw.direction)) return undefined;
  const [categories, to] = [raw.categories, raw.to_emails].map((list) => (Array.isArray(list) ? list.map(String) : []));
  const [from, subject, folder, flag, importance, note, position] = ['from', 'subject', 'folder', 'flag', 'importance', 'note', 'position'].map((field) => textOf(raw, field));
  const recipients = recipientsOf(raw);
  return {
    key: keyOf(raw),
    messageId: textOf(raw, 'message_id'),
    utc: textOf(raw, 'utc'),
    direction: raw.direction as IndexedMessage['direction'],
    from,
    subject,
    folder,
    ...(typeof raw['folder_role'] === 'string' && { folderRole: raw['folder_role'] }),
    flag,
    categories,
    importance,
    note,
    to,
    ...(recipients !== undefined && { recipients }),
    position,
  };
};

const readMessageIndexAt = async (file: string): Promise<Result<MessageIndex, FilesError>> => {
  const index = Bun.file(file);
  if (!(await index.exists())) return err({ kind: 'not-found', path: file, message: `no such file: ${file}` });
  try {
    const text = await index.text();
    const lines = text.split('\n').filter((line) => line.trim() !== '');
    const messages = lines.flatMap((line) => toMessage(jsonFieldsOf(line)) ?? []);
    return ok({ messages, badLines: lines.length - messages.length });
  } catch (error) {
    return err({ kind: 'read-failed', path: file, message: formatError(error) });
  }
};

const datedFile = async (folder: string, file: string): Promise<StoreFile> => {
  const info = await stat(file);
  return { path: path.relative(folder, file).replaceAll('\\', '/'), modifiedAt: info.mtime.toISOString() };
};

// Only a folder that is not there is not found. A file that goes away between the listing and its date is a failed read:
// the listing is not complete.
const isAbsent = (folder: string, error: unknown): boolean => {
  const { code, path: at } = error as { readonly code?: unknown; readonly path?: unknown };
  return code === 'ENOENT' && at === folder;
};

const listFilesAt = async (folder: string): Promise<Result<ReadonlyArray<StoreFile>, FilesError>> => {
  try {
    const entries = await readdir(folder, { recursive: true, withFileTypes: true });
    const files = entries.filter((entry) => entry.isFile()).map((entry) => path.join(entry.parentPath, entry.name));
    return ok(await Promise.all(files.map(async (file) => datedFile(folder, file))));
  } catch (error) {
    return err({ kind: isAbsent(folder, error) ? 'not-found' : 'read-failed', path: folder, message: formatError(error) });
  }
};

const readMessageTextAt = async (file: string, position: number, messageId?: string): Promise<Result<string, FilesError>> => {
  const note = Bun.file(file);
  if (!(await note.exists())) return err({ kind: 'not-found', path: file, message: `no such file: ${file}` });
  try {
    const text = ownTextOf(await note.text(), position, messageId);
    return text === undefined ? err({ kind: 'not-found', path: file, message: `no message ${position} in ${file}` }) : ok(text);
  } catch (error) {
    return err({ kind: 'read-failed', path: file, message: formatError(error) });
  }
};

export const createOfficeStore = (): Store => ({ readMessageIndex: readMessageIndexAt, listFiles: listFilesAt, readMessageText: readMessageTextAt });
