// The version of a note at the cursor. decant moves the old version of a note to `_archive/<UTC day>/<same path>` (or
// `<day>-2`, `<day>-3`) before it writes the note again (decant `src/use-cases/put-aside.ts`). A move keeps the time of
// the file, so the version at the cursor is the newest copy with a time at or before the cursor.

export type DatedFile = { readonly path: string; readonly modifiedAt: string };
export type VersionAt = { readonly kind: 'note' } | { readonly kind: 'archive'; readonly path: string } | { readonly kind: 'none' };

const ARCHIVED = /^_archive\/\d{4}-\d{2}-\d{2}(?:-\d+)?\/(.+)$/;

// `path` is from the store folder. The note itself is the version at the cursor when it did not change after it.
export const versionAt = (path: string, files: ReadonlyArray<DatedFile>, cursor: number): VersionAt => {
  const note = files.find((file) => file.path === path);
  if (note !== undefined && Date.parse(note.modifiedAt) <= cursor) return { kind: 'note' };
  const copies = files.filter((file) => ARCHIVED.exec(file.path)?.[1] === path && Date.parse(file.modifiedAt) <= cursor);
  const newest = copies.toSorted((left, right) => Date.parse(right.modifiedAt) - Date.parse(left.modifiedAt)).at(0);
  return newest === undefined ? { kind: 'none' } : { kind: 'archive', path: newest.path };
};
