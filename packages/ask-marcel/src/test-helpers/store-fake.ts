import type { IndexedMessage } from '../domain/message-index.ts';
import { err, ok } from '../domain/result.ts';
import type { FilesError } from '../use-cases/ports/files.ts';
import type { Store, StoreFile } from '../use-cases/ports/store.ts';

export type StoreFakeSeed = {
  // The message index at each path. A path with no index is not found.
  readonly indexes?: Readonly<Record<string, ReadonlyArray<IndexedMessage>>>;
  readonly badLines?: number;
  // The files of the store folder. With no seed, the store has no other file.
  readonly files?: ReadonlyArray<StoreFile>;
  readonly failListWith?: FilesError;
  // Other folders that `listFiles` reads (the output folders of the plugins). A folder named here as missing is not found.
  readonly outputs?: Readonly<Record<string, ReadonlyArray<StoreFile>>>;
  readonly missingFolders?: ReadonlyArray<string>;
  // The text of each message, keyed `<thread note path>#<position>`. A message with no text is not found.
  readonly messageTexts?: Readonly<Record<string, string>>;
};

export const createStoreFake = (seed: StoreFakeSeed = {}): Store => ({
  readMessageIndex: async (path) => {
    const messages = seed.indexes?.[path];
    return messages === undefined ? err({ kind: 'not-found', path, message: `no such path: ${path}` }) : ok({ messages, badLines: seed.badLines ?? 0 });
  },
  listFiles: async (folder) => {
    if (seed.failListWith !== undefined) return err(seed.failListWith);
    if ((seed.missingFolders ?? []).includes(folder)) return err({ kind: 'not-found', path: folder, message: `no such folder: ${folder}` });
    return ok(seed.outputs?.[folder] ?? seed.files ?? []);
  },
  readMessageText: async (note, position) => {
    const text = seed.messageTexts?.[`${note}#${position}`];
    return text === undefined ? err({ kind: 'not-found', path: note, message: `no message ${position} in ${note}` }) : ok(text);
  },
});
