import { jsonFieldsOf } from './utilities/json-fields.ts';

// The store update can write the note of a To Do task again when nothing changed in To Do: the first update of 0.3.0
// corrects each due day that an older version read one day early, and puts the note in the folder of the right day. The
// change file then gives a row `moved` with an empty `what`, or no row when only the day of completion was wrong
// (ask-marcel-office-sync `docs/change-file.md`, "The rows of the calendar, To Do and Planner"). Such a note is not news.

const TODO_FOLDER = 'To Do/';

// A path from the store folder.
export const isTaskNote = (path: string): boolean => path.startsWith(TODO_FOLDER);

const isOnlyMoved = ({ kind, what }: Readonly<Record<string, unknown>>): boolean => kind === 'moved' && Array.isArray(what) && what.length === 0;

// The ids of the tasks that changed in To Do, from the rows of a change file. The last line of a run that was stopped can
// be cut: it names none.
export const changedTasksIn = (changeFile: string): ReadonlyArray<unknown> =>
  changeFile
    .split('\n')
    .map((line) => jsonFieldsOf(line))
    .flatMap((row) => (row.source_kind === 'todo' && !isOnlyMoved(row) ? [row.key] : []));

// The ids of the tasks that a change file gives as new: a task made since, or each task of a list that is copied for the
// first time.
export const addedTasksIn = (changeFile: string): ReadonlyArray<unknown> =>
  changeFile
    .split('\n')
    .map((line) => jsonFieldsOf(line))
    .flatMap((row) => (row.source_kind === 'todo' && row.kind === 'added' ? [row.key] : []));

// `To Do/Garden/undated/Buy seeds.md` is a note of the list `Garden`.
export const taskListOf = (path: string): string => path.split('/', 2)[1] ?? '';

// The front matter ends at its second `---`. A status that is not `completed` (`inProgress`, `deferred`) is open.
export const isOpenTask = (note: string): boolean => !/^status: "?completed"?$/m.test(note.split(/^---$/m, 2)[1] ?? '');

// A To Do list that is copied for the first time, and the number of its open tasks.
export type NewTaskList = { readonly name: string; readonly open: number };
