import type { Change } from '../domain/changes.ts';
import { changedTasksIn, isTaskNote } from '../domain/todo-rewrite.ts';
import { changedItemOf } from '../domain/write-log.ts';
import type { RewriteDeps } from './group-rewrites.ts';
import { changeFilesAfter } from './group-rewrites.ts';

// The notes of To Do tasks that the store update only wrote again: no row after the cursor says that the task changed,
// and its last change in To Do came before the cursor. When the program cannot tell, the note stays news.
export const rewrittenTasks = async (deps: RewriteDeps, changes: ReadonlyArray<Change>, cursor: number): Promise<ReadonlySet<string>> => {
  const notes = changes.flatMap((change) => (change.source === 'file' && isTaskNote(change.path) ? change.path : []));
  const texts = notes.length === 0 ? undefined : await changeFilesAfter(deps, cursor);
  if (texts === undefined) return new Set();
  const changed = new Set(texts.flatMap((text) => changedTasksIn(text)));
  const judged = await Promise.all(
    notes.map(async (path) => {
      const note = await deps.files.readText(`${deps.storeFolder}/${path}`);
      const { ids, changedAt } = changedItemOf(note.ok ? note.value : '');
      const isOld = changedAt !== undefined && changedAt < cursor;
      return isOld && ids.length > 0 && ids.every((id) => !changed.has(id)) ? path : [];
    })
  );
  return new Set(judged.flat());
};
