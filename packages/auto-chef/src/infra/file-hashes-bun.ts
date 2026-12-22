import type { Result } from '../domain/result.ts';
import { err, ok } from '../domain/result.ts';
import { formatError } from '../domain/utilities/format-error.ts';
import type { FileHashes } from '../use-cases/ports/file-hashes.ts';
import type { FilesError } from '../use-cases/ports/files.ts';

// The file is read in parts: a program that a plugin starts can have a size of 100 MB.
const hashOfFile = async (path: string): Promise<Result<string, FilesError>> => {
  const file = Bun.file(path);
  if (!(await file.exists())) return err({ kind: 'not-found', path, message: `no such file: ${path}` });
  try {
    const hasher = new Bun.CryptoHasher('sha256');
    for await (const part of file.stream()) hasher.update(part);
    return ok(hasher.digest('hex'));
  } catch (error) {
    return err({ kind: 'read-failed', path, message: formatError(error) });
  }
};

export const createBunFileHashes = (): FileHashes => ({ hashOf: hashOfFile });
