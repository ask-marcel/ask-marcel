// The Bun file API follows each link, and cannot make a file only when it is not there: `node:fs/promises` takes these calls,
// the directory carve-out of rule 20.
import { constants } from 'node:fs';
import type { Stats } from 'node:fs';
import { lstat, mkdir, open, readdir, realpath, rm } from 'node:fs/promises';
import path from 'node:path';
import type { Result } from '../domain/result.ts';
import { err, ok } from '../domain/result.ts';
import { formatError } from '../domain/utilities/format-error.ts';
import type { PlainEntry, PlainFiles, PlainFilesError } from '../use-cases/ports/plain-files.ts';

type Kind = PlainFilesError['kind'];

// ELOOP: the file became a link after the look at it. EFBIG: the disk takes no file of this size.
const KINDS: Readonly<Record<string, Kind>> = { ENOENT: 'not-found', EEXIST: 'taken', ELOOP: 'not-plain', ENOSPC: 'disk-full', EDQUOT: 'disk-full', EFBIG: 'disk-full' };

const failure = (kind: Kind, message: string): Result<never, PlainFilesError> => err({ kind, message });

const attempt = async <T>(other: Kind, act: () => Promise<Result<T, PlainFilesError>>): Promise<Result<T, PlainFilesError>> => {
  try {
    return await act();
  } catch (error) {
    return failure(KINDS[String((error as { readonly code?: unknown } | undefined)?.code)] ?? other, formatError(error));
  }
};

const kindOf = (info: Stats): PlainEntry['kind'] => {
  if (info.isSymbolicLink()) return 'link';
  if (info.isFile()) return 'file';
  return info.isDirectory() ? 'folder' : 'other';
};

const entryAt = async (folder: string, name: string): Promise<PlainEntry> => {
  const info = await lstat(path.join(folder, name));
  return { name, kind: kindOf(info), size: info.size };
};

// Windows has no such mark: there the look before the read is all.
const NO_LINK = constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0);

const readAt: PlainFiles['read'] = async (target, most) =>
  attempt('read-failed', async () => {
    // First: to open a pipe would wait for ever.
    const info = await lstat(target);
    if (!info.isFile()) return failure('not-plain', `${target} is not a plain file`);
    await using file = await open(target, NO_LINK);
    const { size } = await file.stat();
    return size > most ? failure('too-large', `${target} has ${size} bytes`) : ok(await file.readFile());
  });

const writeNew = async (target: string, data: Uint8Array): Promise<Result<true, PlainFilesError>> => {
  const file = await open(target, 'wx', 0o600);
  // From here on the file is ours.
  const written = await attempt('write-failed', async () => {
    await file.writeFile(data);
    await file.sync();
    return ok(true as const);
  });
  await file.close();
  if (!written.ok) await rm(target, { force: true });
  return written;
};

const makeFolderAt: PlainFiles['makeFolder'] = async (folder) => {
  const made = await attempt('write-failed', async () => ok(await mkdir(folder, { recursive: true })));
  if (made.ok) return ok(true);
  // A file in the place of the folder is no file of the caller that is `taken`.
  return failure(made.error.kind === 'disk-full' ? 'disk-full' : 'write-failed', made.error.message);
};

const createAt: PlainFiles['create'] = async (target, data) => {
  const folder = await makeFolderAt(path.dirname(target));
  return folder.ok ? attempt('write-failed', async () => writeNew(target, data)) : folder;
};

// Windows has `\\`: the paths of the program have `/`.
const realAt: PlainFiles['realOf'] = async (folder) =>
  attempt('read-failed', async () => {
    const real = await realpath(folder);
    return ok(real.replaceAll(path.sep, '/'));
  });

export const createBunPlainFiles = (): PlainFiles => ({
  realOf: realAt,
  list: async (folder) =>
    attempt('read-failed', async () => {
      const info = await lstat(folder);
      if (!info.isDirectory()) return failure('not-plain', `${folder} is not a plain folder`);
      const names = await readdir(folder);
      return ok(await Promise.all(names.map(async (name) => entryAt(folder, name))));
    }),
  read: readAt,
  makeFolder: makeFolderAt,
  create: createAt,
});
