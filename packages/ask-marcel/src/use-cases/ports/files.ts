import type { Result } from '../../domain/result.ts';

export type FilesError = { readonly kind: 'not-found' | 'read-failed' | 'write-failed' | 'remove-failed'; readonly path: string; readonly message: string };

// One entry of a folder: a file or a subfolder, with its last change in UTC.
export type FolderEntry = { readonly name: string; readonly isFolder: boolean; readonly modifiedAt: string };

export type Files = {
  readonly listFileNames: (folder: string) => Promise<Result<ReadonlyArray<string>, FilesError>>;
  readonly readText: (path: string) => Promise<Result<string, FilesError>>;
  // Is there a file or a folder at this path? An error other than "not there" is a failure.
  readonly exists: (path: string) => Promise<Result<boolean, FilesError>>;
  // Writes the whole file and makes its folders. A reader never sees half a file.
  readonly writeText: (path: string, text: string) => Promise<Result<true, FilesError>>;
  readonly listEntries: (folder: string) => Promise<Result<ReadonlyArray<FolderEntry>, FilesError>>;
  // The bytes of each file under the folder, its subfolders too.
  readonly folderBytes: (folder: string) => Promise<Result<number, FilesError>>;
  // Removes a file, or a folder with all that it holds. Only for data that has an expiry.
  readonly remove: (path: string) => Promise<Result<true, FilesError>>;
};
