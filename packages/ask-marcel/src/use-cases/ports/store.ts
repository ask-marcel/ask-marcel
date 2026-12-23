import type { IndexedMessage } from '../../domain/message-index.ts';
import type { Result } from '../../domain/result.ts';
import type { FilesError } from './files.ts';

// The messages of one message index. A line that is not a message is counted, not read.
export type MessageIndex = { readonly messages: ReadonlyArray<IndexedMessage>; readonly badLines: number };

// A file of the store: its path from the store folder, with `/`, and its last change in UTC.
export type StoreFile = { readonly path: string; readonly modifiedAt: string };

// The ask-marcel-office-sync store, read only. The snapshot of a run is a copy of a message index, so the same reader reads it.
export type Store = {
  readonly readMessageIndex: (path: string) => Promise<Result<MessageIndex, FilesError>>;
  // `not-found` only when the folder is not there. Each other cause is `read-failed`: the folder can hold files.
  readonly listFiles: (folder: string) => Promise<Result<ReadonlyArray<StoreFile>, FilesError>>;
  // The own text of one message of a thread note: the section with its Graph id, or at `position` (1 for the first message) when no section has the id, with no heading, no data line, no line of ids and no quoted part.
  readonly readMessageText: (note: string, position: number, messageId?: string) => Promise<Result<string, FilesError>>;
};
