import type { Result } from '../../domain/result.ts';
import type { FilesError } from './files.ts';

// The SHA-256 of the bytes of a file, in hex. A folder is not a file: `read-failed`.
export type FileHashes = { readonly hashOf: (path: string) => Promise<Result<string, FilesError>> };
