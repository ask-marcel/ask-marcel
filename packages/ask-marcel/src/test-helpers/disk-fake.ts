import type { Result } from '../domain/result.ts';
import { err, ok } from '../domain/result.ts';
import type { Files, FilesError } from '../use-cases/ports/files.ts';
import type { FolderMove, FolderMoveError } from '../use-cases/ports/folder-move.ts';

export type DiskFakeSeed = {
  readonly texts?: Readonly<Record<string, string>>;
  // The answers of the first renames, in order: an error, and the folder stays. After them, a rename works.
  readonly renameErrors?: ReadonlyArray<FolderMoveError['kind']>;
  // The paths that cannot be read, written, removed, claimed, copied to or listed.
  readonly fail?: Partial<Record<'exists' | 'read' | 'write' | 'remove' | 'claim' | 'copy' | 'list', string>>;
  // The files whose bytes are no UTF-8 text.
  readonly notText?: ReadonlyArray<string>;
  // The last change of a file, in UTC. A path that is not here changed long ago.
  readonly changedAt?: Readonly<Record<string, string>>;
  // Runs just before a claim, for what another program does at that moment.
  readonly onClaim?: (path: string, disk: Map<string, string>) => void;
  // Runs at each wait, for what another program does in that time.
  readonly onWait?: (disk: Map<string, string>) => void;
};

// One disk for the two ports: a rename changes what the next read gives. A folder is there while a file is in it.
export type DiskFake = { readonly files: Files; readonly folders: FolderMove; readonly texts: Map<string, string>; readonly waits: ReadonlyArray<number> };

const failed = (kind: FilesError['kind'], path: string): Result<never, FilesError> => err({ kind, path, message: `${kind} ${path}` });

const refuse = (kind: FolderMoveError['kind'], path: string): Result<never, FolderMoveError> => err({ kind, message: `${kind} ${path}` });

export const createDiskFake = (seed: DiskFakeSeed = {}): DiskFake => {
  const texts = new Map(Object.entries(seed.texts ?? {}));
  const renameErrors = [...(seed.renameErrors ?? [])];
  const waits: number[] = [];
  const isThere = (path: string): boolean => texts.has(path) || texts.keys().some((one) => one.startsWith(`${path}/`));
  const namesIn = (folder: string): ReadonlyArray<string> =>
    texts
      .keys()
      .filter((one) => one.startsWith(`${folder}/`))
      .map((one) => one.slice(folder.length + 1))
      .toArray();
  const files: Files = {
    exists: async (path) => (seed.fail?.exists === path ? failed('read-failed', path) : ok(isThere(path))),
    readText: async (path) => {
      const text = texts.get(path);
      if (seed.fail?.read === path) return failed('read-failed', path);
      return text === undefined ? failed('not-found', path) : ok(text);
    },
    writeText: async (path, text) => {
      if (seed.fail?.write === path) return failed('write-failed', path);
      texts.set(path, text);
      return ok(true);
    },
    listFileNames: async (folder) => {
      if (seed.fail?.list === folder) return failed('read-failed', folder);
      return isThere(folder) ? ok(namesIn(folder).filter((name) => !name.includes('/'))) : failed('not-found', folder);
    },
    listEntries: async (folder) => failed('not-found', folder),
    folderBytes: async (folder) => failed('not-found', folder),
    remove: async (path) => {
      if (seed.fail?.remove === path) return failed('remove-failed', path);
      texts.delete(path);
      return ok(true);
    },
  };
  const kindAt = (path: string): 'none' | 'file' | 'folder' => {
    if (texts.has(path)) return 'file';
    return isThere(path) ? 'folder' : 'none';
  };
  // As the disk: a file cannot be made in a folder that is not there. The folder of the workspace is always there.
  const hasFolder = (path: string): boolean => {
    const folder = path.slice(0, path.lastIndexOf('/'));
    return isThere(folder) || !folder.includes('/.');
  };
  const folders: FolderMove = {
    kindOf: async (path) => (seed.fail?.exists === path ? refuse('failed', path) : ok(kindAt(path))),
    rename: async (from, to) => {
      const kind = renameErrors.shift() ?? (isThere(to) ? 'taken' : undefined) ?? (isThere(from) ? undefined : 'gone');
      if (kind !== undefined) return refuse(kind, from);
      const inside = [...texts].filter(([one]) => one.startsWith(`${from}/`));
      for (const [path, text] of inside) {
        texts.delete(path);
        texts.set(`${to}${path.slice(from.length)}`, text);
      }
      return ok(true);
    },
    claim: async (path, text) => {
      seed.onClaim?.(path, texts);
      if (seed.fail?.claim === path) return refuse('failed', path);
      if (isThere(path)) return refuse('taken', path);
      if (!hasFolder(path)) return refuse('gone', path);
      texts.set(path, text);
      return ok(true);
    },
    readUtf8: async (path) => {
      const text = texts.get(path);
      if (seed.fail?.read === path) return refuse('failed', path);
      if (seed.notText?.includes(path) === true) return refuse('not-text', path);
      return text === undefined ? refuse('gone', path) : ok(text);
    },
    copy: async (from, to) => {
      if (seed.fail?.copy === to) return refuse('failed', to);
      if (texts.has(to)) return refuse('taken', to);
      texts.set(to, texts.get(from) ?? '');
      return ok(true);
    },
    modifiedAt: async (path) => (texts.has(path) ? ok(seed.changedAt?.[path] ?? '2026-01-01T00:00:00.000Z') : refuse('gone', path)),
    wait: async (ms) => {
      waits.push(ms);
      seed.onWait?.(texts);
      // Gives the other start of a test its turn.
      await Bun.sleep(0);
    },
  };
  return { files, folders, texts, waits };
};
