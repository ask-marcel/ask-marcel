// Bun has no primitive that lists a folder, so `node:fs/promises` takes that one call: the
// directory carve-out of rule 20. Each file read stays on the Bun file API.
import { mkdir, readdir, rename, rm, stat } from 'node:fs/promises';
import path from 'node:path';
import type { Result } from '../domain/result.ts';
import { err, ok } from '../domain/result.ts';
import { formatError } from '../domain/utilities/format-error.ts';
import type { Files, FilesError, FolderEntry } from '../use-cases/ports/files.ts';

const readTextAt = async (path: string): Promise<Result<string, FilesError>> => {
  const file = Bun.file(path);
  if (!(await file.exists())) return err({ kind: 'not-found', path, message: `no such file: ${path}` });
  try {
    return ok(await file.text());
  } catch (error) {
    return err({ kind: 'read-failed', path, message: formatError(error) });
  }
};

// "Not there" is a normal answer for a new workspace. Any other error (access denied, a file where a
// folder must be) is a failure that the owner must see.
const isMissing = (error: unknown): boolean => (error as { readonly code?: unknown } | undefined)?.code === 'ENOENT';

const failureAt = (path: string, error: unknown): FilesError => ({ kind: isMissing(error) ? 'not-found' : 'read-failed', path, message: formatError(error) });

const listFileNamesAt = async (folder: string): Promise<Result<ReadonlyArray<string>, FilesError>> => {
  try {
    const entries = await readdir(folder, { withFileTypes: true });
    return ok(entries.filter((entry) => entry.isFile()).map((entry) => entry.name));
  } catch (error) {
    return err(failureAt(folder, error));
  }
};

const existsAt = async (path: string): Promise<Result<boolean, FilesError>> => {
  try {
    await stat(path);
    return ok(true);
  } catch (error) {
    return isMissing(error) ? ok(false) : err(failureAt(path, error));
  }
};

const removeAt = async (target: string): Promise<Result<true, FilesError>> => {
  try {
    await rm(target, { recursive: true, force: true });
    return ok(true);
  } catch (error) {
    return err({ kind: 'remove-failed', path: target, message: formatError(error) });
  }
};

// The text goes to a file next to the target, then a rename puts it in place: a stop never leaves half a file.
const writeTextAt = async (target: string, text: string): Promise<Result<true, FilesError>> => {
  const temporary = `${target}.${process.pid}.tmp`;
  try {
    await mkdir(path.dirname(target), { recursive: true });
    await Bun.write(temporary, text);
    await rename(temporary, target);
    return ok(true);
  } catch (error) {
    // The owner sees the folder of the plan: no rest of a write stays in it.
    await removeAt(temporary);
    return err({ kind: 'write-failed', path: target, message: formatError(error) });
  }
};

const entryAt = async (folder: string, name: string): Promise<FolderEntry> => {
  const info = await stat(path.join(folder, name));
  return { name, isFolder: info.isDirectory(), modifiedAt: info.mtime.toISOString() };
};

const listEntriesAt = async (folder: string): Promise<Result<ReadonlyArray<FolderEntry>, FilesError>> => {
  try {
    const names = await readdir(folder);
    return ok(await Promise.all(names.map(async (name) => entryAt(folder, name))));
  } catch (error) {
    return err(failureAt(folder, error));
  }
};

// Each file of the folder and of its subfolders, by its size on disk.
const folderBytesAt = async (folder: string): Promise<Result<number, FilesError>> => {
  try {
    const names = await readdir(folder, { recursive: true });
    const sizes = await Promise.all(names.map(async (name) => stat(path.join(folder, name))));
    return ok(sizes.reduce((total, info) => (info.isFile() ? total + info.size : total), 0));
  } catch (error) {
    return err(failureAt(folder, error));
  }
};

export const createBunFiles = (): Files => ({
  readText: readTextAt,
  listFileNames: listFileNamesAt,
  exists: existsAt,
  writeText: writeTextAt,
  listEntries: listEntriesAt,
  folderBytes: folderBytesAt,
  remove: removeAt,
});
