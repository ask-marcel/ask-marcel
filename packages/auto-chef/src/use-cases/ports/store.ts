import type { IndexedMessage } from '../../domain/message-index.ts';
import type { Result } from '../../domain/result.ts';
import type { FilesError } from './files.ts';

// The messages of one message index. A line that is not a message is counted, not read.
export type MessageIndex = { readonly messages: ReadonlyArray<IndexedMessage>; readonly badLines: number };

// A file of the store: its path from the store folder, with `/`, and its last change in UTC.
// `bytes`: the size of the file, when the store gives it.
export type StoreFile = { readonly path: string; readonly modifiedAt: string; readonly bytes?: number };

// The decant store, read only. The snapshot of a run is a copy of a message index, so the same reader reads it.
export type Store = {
  readonly readMessageIndex: (path: string) => Promise<Result<MessageIndex, FilesError>>;
  readonly listFiles: (folder: string) => Promise<Result<ReadonlyArray<StoreFile>, FilesError>>;
  // The own text of one message of a thread note: the section at `position` (1 for the first `## ` heading), with no heading and no data line.
  readonly readMessageText: (note: string, position: number) => Promise<Result<string, FilesError>>;
};
