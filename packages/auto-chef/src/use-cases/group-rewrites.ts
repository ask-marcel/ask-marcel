import type { Change } from '../domain/changes.ts';
import { isChangeFile, isGroupNote, lastPostOf, notesNamedIn } from '../domain/group-rewrite.ts';
import type { Files } from './ports/files.ts';
import type { Store } from './ports/store.ts';

export type RewriteDeps = { readonly files: Files; readonly store: Store; readonly storeFolder: string };

// The notes that the change files of decant after the cursor name, or nothing when the folder of runs or one of these
// files cannot be read. A run that changed no item has no change file, so a store with no such file names no note.
const namedNotes = async (deps: RewriteDeps, cursor: number): Promise<ReadonlySet<unknown> | undefined> => {
  const runs = `${deps.storeFolder}/_runs`;
  const listed = await deps.store.listFiles(runs);
  if (!listed.ok && listed.error.kind !== 'not-found') return undefined;
  const recent = (listed.ok ? listed.value : []).filter((file) => isChangeFile(file.path) && Date.parse(file.modifiedAt) > cursor);
  const texts = await Promise.all(recent.map(async (file) => deps.files.readText(`${runs}/${file.path}`)));
  return texts.every((text) => text.ok) ? new Set(texts.flatMap((text) => notesNamedIn(text.value))) : undefined;
};

// The changed group thread notes that decant only wrote again: no row names the note, and its last post came before the
// cursor. The time of the post is the second proof, because decant deletes old run folders. When the program cannot
// tell, the note stays news.
export const rewrittenNotes = async (deps: RewriteDeps, changes: ReadonlyArray<Change>, cursor: number): Promise<ReadonlySet<string>> => {
  const notes = changes.flatMap((change) => (change.source === 'file' && isGroupNote(change.path) ? change.path : []));
  const named = notes.length === 0 ? undefined : await namedNotes(deps, cursor);
  if (named === undefined) return new Set();
  const judged = await Promise.all(
    notes.map(async (path) => {
      const note = await deps.files.readText(`${deps.storeFolder}/${path}`);
      return !named.has(path) && note.ok && lastPostOf(note.value) < cursor ? path : [];
    })
  );
  return new Set(judged.flat());
};
