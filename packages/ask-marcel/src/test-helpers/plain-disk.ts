import type { Result } from '../domain/result.ts';
import { err, ok } from '../domain/result.ts';
import type { Files, FilesError } from '../use-cases/ports/files.ts';
import type { FolderMove, FolderMoveError } from '../use-cases/ports/folder-move.ts';
import type { PlainEntry, PlainFiles, PlainFilesError } from '../use-cases/ports/plain-files.ts';

type Act = 'list' | 'read' | 'create' | 'rename' | 'remove' | 'write' | 'exists';
type Fault = { readonly act: Act; readonly path: string; readonly kind?: string };

export type PlainDiskSeed = {
  readonly texts?: Readonly<Record<string, string | Uint8Array>>;
  // A link, and the path that it leads to.
  readonly links?: Readonly<Record<string, string>>;
  // Asked before each call: a kind of error in place of the work. A throw stands for a program that was killed at that call.
  readonly fault?: (call: Fault, disk: Map<string, Uint8Array>) => string | undefined | void;
};

// One disk for the ports of a backup and of a restore: what one of them writes, the others see. It keeps bytes.
export type PlainDisk = {
  readonly bytes: Map<string, Uint8Array>;
  readonly plain: PlainFiles;
  readonly files: Files;
  readonly folders: FolderMove;
  readonly text: (path: string) => string | undefined;
  readonly put: (path: string, text: string) => void;
};

const encoded = (text: string | Uint8Array): Uint8Array => (typeof text === 'string' ? new TextEncoder().encode(text) : text);

const plainError = (kind: string, path: string): Result<never, PlainFilesError> => err({ kind: kind as PlainFilesError['kind'], message: `${kind} ${path}` });
const filesError = (kind: string, path: string): Result<never, FilesError> => err({ kind: kind as FilesError['kind'], path, message: `${kind} ${path}` });
const moveError = (kind: string, path: string): Result<never, FolderMoveError> => err({ kind: kind as FolderMoveError['kind'], message: `${kind} ${path}` });

export const createPlainDisk = (seed: PlainDiskSeed = {}): PlainDisk => {
  const bytes = new Map(Object.entries(seed.texts ?? {}).map(([path, text]) => [path, encoded(text)]));
  const links = new Map(Object.entries(seed.links ?? {}));
  const faultAt = (act: Act, path: string): string | undefined => seed.fault?.({ act, path }, bytes) ?? undefined;
  const below = (folder: string): ReadonlyArray<string> => [...bytes.keys(), ...links.keys()].filter((path) => path.startsWith(`${folder}/`));
  const kindAt = (path: string): PlainEntry['kind'] | 'none' => {
    if (links.has(path)) return 'link';
    if (bytes.has(path)) return 'file';
    return below(path).length > 0 ? 'folder' : 'none';
  };
  const text = (path: string): string | undefined => (bytes.has(path) ? new TextDecoder().decode(bytes.get(path)) : undefined);
  const put = (path: string, content: string): void => {
    bytes.set(path, encoded(content));
  };
  const remove = (path: string): void => {
    for (const one of [path, ...below(path)]) bytes.delete(one);
  };

  const plain: PlainFiles = {
    realOf: async (folder) => {
      const link = [...links].find(([path]) => folder === path || folder.startsWith(`${path}/`));
      if (link !== undefined) return ok(`${link[1]}${folder.slice(link[0].length)}`);
      return kindAt(folder) === 'none' ? plainError('not-found', folder) : ok(folder);
    },
    list: async (folder) => {
      const fault = faultAt('list', folder);
      if (fault !== undefined) return plainError(fault, folder);
      if (kindAt(folder) !== 'folder') return plainError(kindAt(folder) === 'none' ? 'not-found' : 'not-plain', folder);
      const names = new Set(below(folder).map((path) => path.slice(folder.length + 1).split('/', 1)[0] ?? ''));
      const entryOf = (name: string): PlainEntry => ({
        name,
        kind: kindAt(`${folder}/${name}`) as PlainEntry['kind'],
        size: bytes.get(`${folder}/${name}`)?.length ?? 0,
      });
      return ok(Array.from(names, (name) => entryOf(name)));
    },
    read: async (path, most) => {
      const [fault, data] = [faultAt('read', path), bytes.get(path)];
      if (fault !== undefined) return plainError(fault, path);
      if (data === undefined) return plainError(kindAt(path) === 'none' ? 'not-found' : 'not-plain', path);
      return data.length > most ? plainError('too-large', path) : ok(data);
    },
    // A folder is there while a file is in it.
    makeFolder: async (folder) => {
      const fault = faultAt('create', folder);
      return fault === undefined ? ok(true) : plainError(fault, folder);
    },
    create: async (path, data) => {
      const fault = faultAt('create', path);
      if (fault !== undefined) return plainError(fault, path);
      if (kindAt(path) !== 'none') return plainError('taken', path);
      bytes.set(path, data);
      return ok(true);
    },
  };

  const files: Files = {
    exists: async (path) => ok(kindAt(path) !== 'none'),
    readText: async (path) => {
      const [fault, content] = [faultAt('read', path), text(path)];
      if (fault !== undefined) return filesError(fault, path);
      return content === undefined ? filesError('not-found', path) : ok(content);
    },
    writeText: async (path, content) => {
      const fault = faultAt('write', path);
      if (fault !== undefined) return filesError(fault, path);
      put(path, content);
      return ok(true);
    },
    listFileNames: async (folder) => {
      const listed = await plain.list(folder);
      return listed.ok ? ok(listed.value.filter(({ kind }) => kind === 'file').map(({ name }) => name)) : filesError(listed.error.kind, folder);
    },
    listEntries: async (folder) => {
      const listed = await plain.list(folder);
      if (!listed.ok) return filesError(listed.error.kind, folder);
      return ok(listed.value.map(({ name, kind }) => ({ name, isFolder: kind === 'folder', modifiedAt: '2026-01-01T00:00:00.000Z' })));
    },
    folderBytes: async (folder) => ok(below(folder).reduce((sum, path) => sum + (bytes.get(path)?.length ?? 0), 0)),
    remove: async (path) => {
      const fault = faultAt('remove', path);
      if (fault !== undefined) return filesError(fault, path);
      remove(path);
      return ok(true);
    },
  };

  const folders: FolderMove = {
    kindOf: async (path) => {
      const [fault, kind] = [faultAt('exists', path), kindAt(path)];
      if (fault !== undefined) return moveError(fault, path);
      return ok(kind === 'folder' || kind === 'none' ? kind : 'file');
    },
    rename: async (from, to) => {
      const fault = faultAt('rename', from);
      if (fault !== undefined) return moveError(fault, from);
      if (kindAt(to) !== 'none') return moveError('taken', to);
      if (kindAt(from) === 'none') return moveError('gone', from);
      for (const path of [from, ...below(from)]) {
        const data = bytes.get(path);
        if (data !== undefined) bytes.set(`${to}${path.slice(from.length)}`, data);
        bytes.delete(path);
      }
      return ok(true);
    },
    claim: async (path, content) => {
      if (kindAt(path) !== 'none') return moveError('taken', path);
      put(path, content);
      return ok(true);
    },
    readUtf8: async (path) => ok(text(path) ?? ''),
    copy: async (from, to) => {
      if (kindAt(to) !== 'none') return moveError('taken', to);
      bytes.set(to, bytes.get(from) ?? encoded(''));
      return ok(true);
    },
    modifiedAt: async (path) => (bytes.has(path) ? ok('2026-01-01T00:00:00.000Z') : moveError('gone', path)),
    wait: async () => Bun.sleep(0),
  };
  return { bytes, plain, files, folders, text, put };
};
