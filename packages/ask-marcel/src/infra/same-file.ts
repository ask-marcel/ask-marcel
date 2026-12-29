// The full way to a file is a question to the disk that the Bun file API does not answer: the boundary carve-out of rule 20.
import { realpathSync } from 'node:fs';

const realOf = (file: string): string | undefined => {
  try {
    return realpathSync.native(file);
  } catch {
    return undefined;
  }
};

// Do the two paths lead to one file, also through a link, or on Windows and Mac in other letters? A file that is not there is no file.
export const isSameFile = (one: string, other: string): boolean => {
  const real = realOf(one);
  return real !== undefined && real === realOf(other);
};
