import type { Change } from '../domain/changes.ts';
import type { ChangedItem } from '../domain/write-log.ts';
import { changedItemOf } from '../domain/write-log.ts';
import type { RewriteDeps } from './group-rewrites.ts';
import { changeFilesAfter } from './group-rewrites.ts';

// A kind of item with a note of its own, such as a To Do task. `changedIn`: the ids that a change file gives as changed, or
// nothing when it does not tell. `isOld`: did the item change last before the cursor, as far as its note says it?
type ItemKind = {
  readonly isNote: (path: string) => boolean;
  readonly changedIn: (changeFile: string) => ReadonlyArray<unknown> | undefined;
  readonly isOld: (item: ChangedItem) => boolean;
};

// The notes that the store update only wrote again: no row after the cursor says that the item changed. When the program
// cannot tell, the note stays news.
export const rewrittenItems = async (deps: RewriteDeps, changes: ReadonlyArray<Change>, cursor: number, kind: ItemKind): Promise<ReadonlySet<string>> => {
  const notes = changes.flatMap((change) => (change.source === 'file' && kind.isNote(change.path) ? change.path : []));
  const texts = notes.length === 0 ? undefined : await changeFilesAfter(deps, cursor);
  const named = texts?.map((text) => kind.changedIn(text));
  if (named?.every((ids) => ids !== undefined) !== true) return new Set();
  const changed = new Set(named.flat());
  const judged = await Promise.all(
    notes.map(async (path) => {
      const note = await deps.files.readText(`${deps.storeFolder}/${path}`);
      const item = changedItemOf(note.ok ? note.value : '');
      return kind.isOld(item) && item.ids.length > 0 && item.ids.every((id) => !changed.has(id)) ? path : [];
    })
  );
  return new Set(judged.flat());
};
