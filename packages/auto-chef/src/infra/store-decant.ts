// Bun has no primitive that lists a folder tree with the dates of its files, so `node:fs/promises`
// takes the listing and the dates: the directory carve-out of rule 20. The index is read with Bun.file.
import { readdir, stat } from 'node:fs/promises';
import path from 'node:path';
import type { IndexedMessage } from '../domain/message-index.ts';
import type { Result } from '../domain/result.ts';
import { err, ok } from '../domain/result.ts';
import { formatError } from '../domain/utilities/format-error.ts';
import { jsonFieldsOf } from '../domain/utilities/json-fields.ts';
import type { FilesError } from '../use-cases/ports/files.ts';
import type { MessageIndex, Store, StoreFile } from '../use-cases/ports/store.ts';

type Raw = Readonly<Record<string, unknown>>;

const DIRECTIONS: ReadonlySet<unknown> = new Set(['received', 'sent', 'draft']);

const textOf = (raw: Raw, field: string): string => (typeof raw[field] === 'string' ? raw[field] : '');

const keyOf = (raw: Raw): string => textOf(raw, 'internet_message_id') || textOf(raw, 'message_id');

// A line of decant's `messages.jsonl` (see `MessageRow` in decant `src/domain/mail-meta.ts`).
const toMessage = (raw: Raw): IndexedMessage | undefined => {
  if (keyOf(raw) === '' || textOf(raw, 'utc') === '' || !DIRECTIONS.has(raw.direction)) return undefined;
  const [categories, to] = [raw.categories, raw.to_emails].map((list) => (Array.isArray(list) ? list.map(String) : []));
  const [from, subject, folder, flag, importance, note, position] = ['from', 'subject', 'folder', 'flag', 'importance', 'note', 'position'].map((field) => textOf(raw, field));
  return {
    key: keyOf(raw),
    messageId: textOf(raw, 'message_id'),
    utc: textOf(raw, 'utc'),
    direction: raw.direction as IndexedMessage['direction'],
    from,
    subject,
    folder,
    flag,
    categories,
    importance,
    note,
    to,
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
  return { path: path.relative(folder, file).replaceAll('\\', '/'), modifiedAt: info.mtime.toISOString(), bytes: info.size };
};

const listFilesAt = async (folder: string): Promise<Result<ReadonlyArray<StoreFile>, FilesError>> => {
  try {
    const entries = await readdir(folder, { recursive: true, withFileTypes: true });
    const files = entries.filter((entry) => entry.isFile()).map((entry) => path.join(entry.parentPath, entry.name));
    return ok(await Promise.all(files.map(async (file) => datedFile(folder, file))));
  } catch (error) {
    return err({ kind: 'not-found', path: folder, message: formatError(error) });
  }
};

// A thread note of decant: front matter, a `# ` title, then one `## ` section for each message, oldest first.
// The first line of a section after its heading is the data line (`from ... · to ... · folder ...`).
const ownText = (note: string, position: number): string | undefined => {
  const sections: ReadonlyArray<string | undefined> = note.split(/^## /m).slice(1);
  const section = sections[position - 1];
  if (section === undefined) return undefined;
  const lines = section.split('\n').slice(1);
  const data = lines.findIndex((line) => line.trim() !== '');
  return lines
    .filter((line, index) => index !== data || !line.startsWith('from '))
    .join('\n')
    .trim();
};

const readMessageTextAt = async (file: string, position: number): Promise<Result<string, FilesError>> => {
  const note = Bun.file(file);
  if (!(await note.exists())) return err({ kind: 'not-found', path: file, message: `no such file: ${file}` });
  try {
    const text = ownText(await note.text(), position);
    return text === undefined ? err({ kind: 'not-found', path: file, message: `no message ${position} in ${file}` }) : ok(text);
  } catch (error) {
    return err({ kind: 'read-failed', path: file, message: formatError(error) });
  }
};

export const createDecantStore = (): Store => ({ readMessageIndex: readMessageIndexAt, listFiles: listFilesAt, readMessageText: readMessageTextAt });
