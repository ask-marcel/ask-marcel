import type { Change } from '../domain/changes.ts';
import { hasEachRow, isChangeFile, isGroupNote, lastPostOf, notesNamedIn } from '../domain/group-rewrite.ts';
import type { Files } from './ports/files.ts';
import type { Store } from './ports/store.ts';

export type RewriteDeps = { readonly files: Files; readonly store: Store; readonly storeFolder: string };

// The texts of the change files of ask-marcel-office-sync after the cursor, or nothing when the folder of runs or one of these files
// cannot be read. A run that changed no item has no change file, so a store with no such file gives no text.
export const changeTextsAfter = async (deps: RewriteDeps, cursor: number): Promise<ReadonlyArray<string> | undefined> => {
  const runs = `${deps.storeFolder}/_runs`;
  const listed = await deps.store.listFiles(runs);
  if (!listed.ok && listed.error.kind !== 'not-found') return undefined;
  const recent = (listed.ok ? listed.value : []).filter((file) => isChangeFile(file.path) && Date.parse(file.modifiedAt) > cursor);
  const texts = await Promise.all(recent.map(async (file) => deps.files.readText(`${runs}/${file.path}`)));
  return texts.every((text) => text.ok) ? texts.map((text) => text.value) : undefined;
};

// The same texts when they can prove that an item did not change, so when none of them can miss a row.
export const changeFilesAfter = async (deps: RewriteDeps, cursor: number): Promise<ReadonlyArray<string> | undefined> => {
  const texts = await changeTextsAfter(deps, cursor);
  return texts?.every((text) => hasEachRow(text)) === true ? texts : undefined;
};

// The changed group thread notes that ask-marcel-office-sync only wrote again: no row names the note, and its last post came before the
// cursor. The time of the post is the second proof, because ask-marcel-office-sync deletes old run folders. When the program cannot
// tell, the note stays news. `readTo`: up to where the last closed run had read the group inboxes. A small fetch leaves them out.
export const rewrittenNotes = async (deps: RewriteDeps, changes: ReadonlyArray<Change>, cursor: number, readTo = cursor): Promise<ReadonlySet<string>> => {
  const notes = changes.flatMap((change) => (change.source === 'file' && isGroupNote(change.path) ? change.path : []));
  const texts = notes.length === 0 ? undefined : await changeFilesAfter(deps, cursor);
  if (texts === undefined) return new Set();
  const named = new Set(texts.flatMap((text) => notesNamedIn(text)));
  const judged = await Promise.all(
    notes.map(async (path) => {
      const note = await deps.files.readText(`${deps.storeFolder}/${path}`);
      return !named.has(path) && note.ok && lastPostOf(note.value) < readTo ? path : [];
    })
  );
  return new Set(judged.flat());
};
