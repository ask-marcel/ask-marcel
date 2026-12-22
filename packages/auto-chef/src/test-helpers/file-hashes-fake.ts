import { err, ok } from '../domain/result.ts';
import type { FileHashes } from '../use-cases/ports/file-hashes.ts';

// The files that are on the disk, by path, each with its content now. The hash of a content is `hash of <content>`. A
// test changes `contents` to change a file. Another path is not there.
export const createFileHashesFake = (contents: Readonly<Record<string, string>>): FileHashes => ({
  hashOf: async (path) => {
    const content = Object.hasOwn(contents, path) ? contents[path] : undefined;
    return content === undefined ? err({ kind: 'not-found', path, message: `no such file: ${path}` }) : ok(`hash of ${content}`);
  },
});
