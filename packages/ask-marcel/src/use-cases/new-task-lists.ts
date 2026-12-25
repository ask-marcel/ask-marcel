import type { Change } from '../domain/changes.ts';
import type { NewTaskList } from '../domain/todo-rewrite.ts';
import { addedTasksIn, isOpenTask, isTaskNote, taskListOf } from '../domain/todo-rewrite.ts';
import { changedItemOf } from '../domain/write-log.ts';
import type { RewriteDeps } from './group-rewrites.ts';
import { changeTextsAfter } from './group-rewrites.ts';
import { sourceNameOf } from './synced-sources.ts';

// `older`: the notes of these lists that the run shows no one by one, because the task changed before the last collect.
export type NewTaskLists = { readonly lists: ReadonlyArray<NewTaskList>; readonly older: ReadonlySet<string> };

type TaskNote = { readonly path: string; readonly ids: ReadonlyArray<string>; readonly changedAt?: number; readonly open: boolean };

const NONE: NewTaskLists = { lists: [], older: new Set() };
// The sync tool writes its own files into the folder of the list: `_index.md`, and `_sync-report.md` when it archived a task
// or could not write one. The notes of the tasks are in the folders of their days, or in `undated`.
const OWN_FILE = '_';

// Each task note of a list. One that cannot be read has no id, so its list is not taken for a new one.
const notesOf = async (deps: RewriteDeps, folder: string): Promise<ReadonlyArray<TaskNote>> => {
  const listed = await deps.store.listFiles(`${deps.storeFolder}/${folder}`);
  const paths = (listed.ok ? listed.value : []).flatMap((file) => (file.path.endsWith('.md') && !file.path.startsWith(OWN_FILE) ? `${folder}/${file.path}` : []));
  const notes = await Promise.all(paths.map(async (path) => ({ path, text: await deps.files.readText(`${deps.storeFolder}/${path}`) })));
  return notes.map(({ path, text }) => (text.ok ? { path, ...changedItemOf(text.value), open: isOpenTask(text.value) } : { path, ids: [], open: true }));
};

// `lastStart`: the start of the last collect. A task that changed after it can be newer than what that collect read.
// The To Do lists that the store update copied for the first time: the change files after the cursor give each task of
// them as new. Their older tasks would flood the plan. When the program cannot tell, each note stays news. A row that is there
// proves enough: a file that lost a row can only make a list look older.
export const newTaskLists = async (deps: RewriteDeps, changes: ReadonlyArray<Change>, cursor: number, lastStart = cursor): Promise<NewTaskLists> => {
  const changed = new Set(changes.flatMap((change) => (change.source === 'file' && isTaskNote(change.path) ? change.path : [])));
  const texts = changed.size === 0 ? undefined : await changeTextsAfter(deps, cursor);
  if (texts === undefined) return NONE;
  const added = new Set(texts.flatMap((text) => addedTasksIn(text)));
  const folders = [...new Set([...changed].map((path) => `To Do/${taskListOf(path)}`))].toSorted((left, right) => left.localeCompare(right));
  const found = await Promise.all(
    folders.map(async (folder) => {
      const notes = await notesOf(deps, folder);
      const isNew = notes.every((note) => note.ids.length > 0 && note.ids.every((id) => added.has(id)));
      const older = notes.filter((note) => changed.has(note.path) && note.changedAt !== undefined && note.changedAt < lastStart);
      if (!isNew || older.length === 0) return [];
      const name = await sourceNameOf(deps.files, deps.storeFolder, folder);
      return [{ list: { name, open: notes.filter((note) => note.open).length }, older: older.map((note) => note.path) }];
    })
  );
  return { lists: found.flat().map(({ list }) => list), older: new Set(found.flat().flatMap(({ older }) => older)) };
};
