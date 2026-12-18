import type { Result } from '../domain/result.ts';
import { err, ok } from '../domain/result.ts';
import type { Files, FilesError, FolderEntry } from '../use-cases/ports/files.ts';

export type FilesFakeSeed = {
  readonly folders?: Readonly<Record<string, ReadonlyArray<string>>>;
  readonly texts?: Readonly<Record<string, string>>;
  readonly failListWith?: FilesError;
  // The paths that are not there. Every other path exists, so a test names only what is missing.
  readonly missing?: ReadonlyArray<string>;
  // The paths that are there but cannot be read.
  readonly failReadAt?: ReadonlyArray<string>;
  // The paths that cannot be written.
  readonly failWriteAt?: ReadonlyArray<string>;
  // The paths that can be written this number of times, and not after that.
  readonly failWriteAfter?: Readonly<Record<string, number>>;
  // The entries of each folder. A folder with no seed is not there.
  readonly entries?: Readonly<Record<string, ReadonlyArray<FolderEntry>>>;
  // The folders that are there but cannot be listed, and the paths that cannot be removed.
  readonly failEntriesAt?: ReadonlyArray<string>;
  readonly failRemoveAt?: ReadonlyArray<string>;
  // The bytes of each folder. A folder with no seed is not there. A folder of failEntriesAt cannot be read.
  readonly folderBytes?: Readonly<Record<string, number>>;
};

export type FilesFake = Files & {
  // Each file that the code wrote, by path, in the order of the writes.
  readonly written: Readonly<Record<string, string>>;
  // Each path that the code removed, in order.
  readonly removed: ReadonlyArray<string>;
};

const notFound = (path: string): Result<never, FilesError> => err({ kind: 'not-found', path, message: `no such path: ${path}` });

const writeFailed = (path: string): Result<never, FilesError> => err({ kind: 'write-failed', path, message: `cannot write ${path}` });

export const createFilesFake = (seed: FilesFakeSeed = {}): FilesFake => {
  const written: Record<string, string> = {};
  const removed: string[] = [];
  const writes: string[] = [];
  return {
    written,
    removed,
    listFileNames: async (folder) => {
      if (seed.failListWith) return err(seed.failListWith);
      const names = seed.folders?.[folder];
      return names === undefined ? notFound(folder) : ok(names);
    },
    readText: async (path) => {
      if ((seed.failReadAt ?? []).includes(path)) return err({ kind: 'read-failed', path, message: `cannot read ${path}` });
      // A file that the code wrote reads back, as on a disk.
      const text = Object.hasOwn(written, path) ? written[path] : seed.texts?.[path];
      return text === undefined ? notFound(path) : ok(text);
    },
    exists: async (path) => ok(!(seed.missing ?? []).includes(path)),
    writeText: async (path, text) => {
      const times = writes.filter((one) => one === path).length;
      if ((seed.failWriteAt ?? []).includes(path) || times >= (seed.failWriteAfter?.[path] ?? Infinity)) return writeFailed(path);
      writes.push(path);
      written[path] = text;
      return ok(true);
    },
    listEntries: async (folder) => {
      if ((seed.failEntriesAt ?? []).includes(folder)) return err({ kind: 'read-failed', path: folder, message: `cannot list ${folder}` });
      const entries = seed.entries?.[folder];
      return entries === undefined ? notFound(folder) : ok(entries);
    },
    folderBytes: async (folder) => {
      if ((seed.failEntriesAt ?? []).includes(folder)) return err({ kind: 'read-failed', path: folder, message: `cannot list ${folder}` });
      const bytes = seed.folderBytes?.[folder];
      return bytes === undefined ? notFound(folder) : ok(bytes);
    },
    remove: async (path) => {
      if ((seed.failRemoveAt ?? []).includes(path)) return err({ kind: 'remove-failed', path, message: `cannot remove ${path}` });
      removed.push(path);
      return ok(true);
    },
  };
};
