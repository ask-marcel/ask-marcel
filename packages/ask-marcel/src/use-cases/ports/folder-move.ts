import type { Result } from '../../domain/result.ts';

// `gone`: the source or its folder is not there. `taken`: the target is there already. `in-use`: a program has a file open.
// `not-text`: the bytes are no UTF-8, so a program that writes the text again would change them.
export type FolderMoveError = { readonly kind: 'gone' | 'taken' | 'in-use' | 'not-text' | 'failed'; readonly message: string };

// The calls that the one-time move of the workspace folder needs besides the port Files.
export type FolderMove = {
  readonly kindOf: (path: string) => Promise<Result<'none' | 'file' | 'folder', FolderMoveError>>;
  // Never replaces what is at the new path.
  readonly rename: (from: string, to: string) => Promise<Result<true, FolderMoveError>>;
  // Makes a file only when nothing is at the path, and makes no folder: of two starts, one gets it.
  readonly claim: (path: string, text: string) => Promise<Result<true, FolderMoveError>>;
  // The text with its byte order mark.
  readonly readUtf8: (path: string) => Promise<Result<string, FolderMoveError>>;
  // Byte for byte, with the folders of the new path. Never replaces a file, and never leaves half a one.
  readonly copy: (from: string, to: string) => Promise<Result<true, FolderMoveError>>;
  // The time of the last change, in UTC.
  readonly modifiedAt: (path: string) => Promise<Result<string, FolderMoveError>>;
  readonly wait: (ms: number) => Promise<void>;
};
