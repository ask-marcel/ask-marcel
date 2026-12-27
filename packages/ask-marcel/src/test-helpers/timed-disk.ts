import type { IndexedMessage } from '../domain/message-index.ts';
import type { Result } from '../domain/result.ts';
import { err, ok } from '../domain/result.ts';
import type { Clock } from '../use-cases/ports/clock.ts';
import type { Files, FilesError, FolderEntry } from '../use-cases/ports/files.ts';
import type { Store } from '../use-cases/ports/store.ts';

export type OnDisk = { readonly text: string; readonly modifiedAt: number };
export type TimedDisk = {
  readonly disk: Map<string, OnDisk>;
  readonly put: (path: string, text: string, modifiedAt?: number) => void;
  readonly files: Files;
  readonly store: Store;
};

const notThere = (path: string): Result<never, FilesError> => err({ kind: 'not-found', path, message: `no such path: ${path}` });

// A disk that keeps when each file was written, with the store on it: what is written is there, and what is removed is gone.
export const createTimedDisk = (clock: Clock): TimedDisk => {
  const disk = new Map<string, OnDisk>();
  const put = (path: string, text: string, modifiedAt = clock.now().getTime()): void => {
    disk.set(path, { text, modifiedAt });
  };
  const below = (folder: string): ReadonlyArray<string> =>
    disk
      .keys()
      .filter((path) => path.startsWith(`${folder}/`))
      .map((path) => path.slice(folder.length + 1))
      .toArray();
  const files: Files = {
    listFileNames: async (folder) => ok(below(folder).filter((path) => !path.includes('/'))),
    readText: async (path) => {
      const file = disk.get(path);
      return file === undefined ? notThere(path) : ok(file.text);
    },
    exists: async (path) => ok(disk.has(path) || below(path).length > 0),
    writeText: async (path, text) => {
      put(path, text);
      return ok(true);
    },
    listEntries: async (folder) => {
      const names = Map.groupBy(below(folder), (path) => path.split('/', 1)[0] ?? '');
      const entries = [...names].map(([name, paths]): FolderEntry => ({ name, isFolder: paths.some((path) => path !== name), modifiedAt: '2026-12-01T00:00:00.000Z' }));
      return entries.length === 0 ? notThere(folder) : ok(entries);
    },
    folderBytes: async () => ok(1),
    remove: async (path) => {
      for (const one of [path, ...disk.keys().filter((other) => other.startsWith(`${path}/`))]) disk.delete(one);
      return ok(true);
    },
  };
  const store: Store = {
    readMessageIndex: async (path) => {
      const file = disk.get(path);
      if (file === undefined) return notThere(path);
      const messages = file.text.split('\n').flatMap((line): IndexedMessage | ReadonlyArray<never> => (line === '' ? [] : (JSON.parse(line) as IndexedMessage)));
      return ok({ messages, badLines: 0 });
    },
    listFiles: async (folder) => {
      const found = disk.entries().filter(([path]) => path.startsWith(`${folder}/`));
      return ok(found.map(([path, { modifiedAt }]) => ({ path: path.slice(folder.length + 1), modifiedAt: new Date(modifiedAt).toISOString() })).toArray());
    },
    readMessageText: async (path) => notThere(path),
  };
  return { disk, put, files, store };
};
