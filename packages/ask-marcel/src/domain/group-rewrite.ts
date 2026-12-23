import { jsonFieldsOf } from './utilities/json-fields.ts';

// The store update writes the notes of a group inbox again one time when their form changes (the form that keeps the quoted part
// of each post). The time of each note changes, and its change file gets no row, because no post changed (ask-marcel-office-sync
// `docs/change-file.md`, "The rows of a group inbox"). Such a note is not news.

const GROUP_FOLDER = 'Group inboxes/';

// A path from the store folder.
export const isGroupNote = (path: string): boolean => path.startsWith(GROUP_FOLDER);

// A path from the folder `_runs` of the store: `<stamp>/changes.jsonl`.
export const isChangeFile = (path: string): boolean => path.endsWith('/changes.jsonl');

// The notes that the rows of a change file name. The last line of a run that was stopped can be cut: it names none.
export const notesNamedIn = (changeFile: string): ReadonlyArray<unknown> => changeFile.split('\n').map((line) => jsonFieldsOf(line).path);

// The time of the last post, from the front matter of the note. NaN when the note does not give it.
export const lastPostOf = (note: string): number => {
  const frontMatter = note.slice(0, note.indexOf('\n---'));
  return Date.parse(String(/^last_message: "(.+)"$/m.exec(frontMatter)?.[1]));
};
