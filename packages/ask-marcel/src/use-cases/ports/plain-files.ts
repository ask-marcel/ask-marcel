import type { Result } from '../../domain/result.ts';

// `link`: a link or a junction, which can lead to another place. `other`: no file and no folder, for example a pipe.
export type PlainEntry = { readonly name: string; readonly kind: 'file' | 'folder' | 'link' | 'other'; readonly size: number };

// `not-plain`: a link, a folder or another thing in the place of a file. `taken`: something is there already.
export type PlainFilesError = { readonly kind: 'not-found' | 'not-plain' | 'too-large' | 'read-failed' | 'taken' | 'disk-full' | 'write-failed'; readonly message: string };

// The bytes of files, with no way through a link: for a backup, which must not take in what lies in another place.
export type PlainFiles = {
  // The full path of a folder, with no link in it and with `/`.
  readonly realOf: (folder: string) => Promise<Result<string, PlainFilesError>>;
  readonly list: (folder: string) => Promise<Result<ReadonlyArray<PlainEntry>, PlainFilesError>>;
  // `most`: a larger file is not read.
  readonly read: (path: string, most: number) => Promise<Result<Uint8Array, PlainFilesError>>;
  // With the folders above it. One that is there stays as it is.
  readonly makeFolder: (folder: string) => Promise<Result<true, PlainFilesError>>;
  // Makes a new file for this user only, with its folders. Never writes over one, and a failed write leaves no part of it.
  readonly create: (path: string, data: Uint8Array) => Promise<Result<true, PlainFilesError>>;
};
