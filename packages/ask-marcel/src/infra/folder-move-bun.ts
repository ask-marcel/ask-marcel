// Bun has no primitive that renames a folder, that makes a file only when it is not there, or that tells a file from a
// folder: `node:fs/promises` takes these calls, the directory carve-out of rule 20.
import { copyFile, mkdir, open, rename, rm, stat } from 'node:fs/promises';
import path from 'node:path';
import type { Result } from '../domain/result.ts';
import { err, ok } from '../domain/result.ts';
import { formatError } from '../domain/utilities/format-error.ts';
import type { FolderMove, FolderMoveError } from '../use-cases/ports/folder-move.ts';

// Windows gives EPERM, EACCES or EBUSY for a folder with an open file.
const KINDS: Readonly<Record<string, FolderMoveError['kind']>> = {
  ENOENT: 'gone',
  EEXIST: 'taken',
  ENOTEMPTY: 'taken',
  EPERM: 'in-use',
  EACCES: 'in-use',
  EBUSY: 'in-use',
};

const failureOf = (error: unknown): FolderMoveError => ({
  kind: KINDS[String((error as { readonly code?: unknown } | undefined)?.code)] ?? 'failed',
  message: formatError(error),
});

const attempt = async <T>(act: () => Promise<T>): Promise<Result<T, FolderMoveError>> => {
  try {
    return ok(await act());
  } catch (error) {
    return err(failureOf(error));
  }
};

const done = async (act: () => Promise<unknown>): Promise<Result<true, FolderMoveError>> => {
  const ended = await attempt(act);
  return ended.ok ? ok(true) : ended;
};

const UTF8 = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true });

const textOf = (bytes: Uint8Array): Result<string, FolderMoveError> => {
  try {
    return ok(UTF8.decode(bytes));
  } catch {
    return err({ kind: 'not-text', message: 'the file is no UTF-8 text' });
  }
};

// On a full disk, the file comes and its text does not. An empty lock would stop each start for ten minutes, so it goes again.
const claimAt = async (target: string, text: string): Promise<void> => {
  const file = await open(target, 'wx');
  // From here on the file is ours.
  const written = await attempt(async () => file.writeFile(text));
  await file.close();
  if (written.ok) return;
  await rm(target, { force: true });
  throw new Error(written.error.message);
};

const kindAt: FolderMove['kindOf'] = async (target) => {
  const info = await attempt(async () => stat(target));
  if (info.ok) return ok(info.value.isDirectory() ? 'folder' : 'file');
  return info.error.kind === 'gone' ? ok('none') : info;
};

export const createBunFolderMove = (): FolderMove => ({
  kindOf: kindAt,
  rename: async (from, to) => {
    // Linux and Mac replace an empty folder with no error.
    const there = await attempt(async () => stat(to));
    if (there.ok) return err({ kind: 'taken', message: `${to} is there already` });
    return done(async () => rename(from, to));
  },
  claim: async (target, text) => done(async () => claimAt(target, text)),
  readUtf8: async (target) => {
    const bytes = await attempt(async () => Bun.file(target).bytes());
    return bytes.ok ? textOf(bytes.value) : bytes;
  },
  copy: async (from, to) => {
    const there = await kindAt(to);
    if (there.ok && there.value !== 'none') return err({ kind: 'taken', message: `${to} is there already` });
    return done(async () => {
      await mkdir(path.dirname(to), { recursive: true });
      const temporary = `${to}.${process.pid}.tmp`;
      await copyFile(from, temporary);
      await rename(temporary, to);
    });
  },
  modifiedAt: async (target) => {
    const info = await attempt(async () => stat(target));
    return info.ok ? ok(info.value.mtime.toISOString()) : info;
  },
  wait: async (ms) => Bun.sleep(ms),
});
