// An ask-marcel-office-sync store has a source when its folder holds a folder of synced items (`Mailbox`, `Calendar`, a site,
// a Team). The dot folders and the `_` folders are ask-marcel-office-sync's own, and `Picked` holds single items, not a source.
// No private file of ask-marcel-office-sync is read: only the names of the top folders.
const NOT_A_SOURCE: ReadonlySet<string> = new Set(['Picked']);

export const isSourceFolder = (entry: { readonly name: string; readonly isFolder: boolean }): boolean =>
  entry.isFolder && !/^[._]/.test(entry.name) && !NOT_A_SOURCE.has(entry.name);

export const hasSource = (entries: ReadonlyArray<{ readonly name: string; readonly isFolder: boolean }>): boolean => entries.some((entry) => isSourceFolder(entry));
