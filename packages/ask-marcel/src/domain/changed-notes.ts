import { isTime } from './run-state.ts';
import { jsonFieldsOf } from './utilities/json-fields.ts';

// Before ask-marcel-office-sync writes over a note that is not as its last run left it, it puts a copy into `_archive/`, because somebody
// may have written there. `.last-update.json` counts these notes for its last run only, so `.marcel/changed-notes.json` keeps them for
// some days: a scheduled run can have no reader.
export type ChangedNotes = { readonly at: string; readonly count: number; readonly folders: ReadonlyArray<string> };

const KEEP_MS = 7 * 86_400_000;
const FOLDER = /^_archive\/(?!\.+$)[\w.-]+$/;

const fieldsOf = (value: unknown): Readonly<Record<string, unknown>> => new Object(value) as Record<string, unknown>;

const entryOf = (at: unknown, value: unknown): ReadonlyArray<ChangedNotes> => {
  const { count, folders } = fieldsOf(value);
  const known = Array.isArray(folders) ? folders.filter((folder): folder is string => typeof folder === 'string' && FOLDER.test(folder)) : [];
  return isTime(at) && Number.isSafeInteger(count) && Number(count) > 0 && known.length > 0 ? [{ at, count: Number(count), folders: known }] : [];
};

// `text`: the file `.last-update.json` after a run. An older sync tool does not count.
export const changedNotesOf = (text: string): ReadonlyArray<ChangedNotes> => {
  const { last_run: at, changed_notes: changed } = jsonFieldsOf(text);
  return entryOf(at, changed);
};

export const parseChangedNotes = (text: string): ReadonlyArray<ChangedNotes> => {
  const { runs } = jsonFieldsOf(text);
  return Array.isArray(runs) ? runs.flatMap((run: unknown) => entryOf(fieldsOf(run)['at'], run)) : [];
};
export const changedNotesText = (runs: ReadonlyArray<ChangedNotes>): string => `${JSON.stringify({ runs })}\n`;

export const recentNotes = (runs: ReadonlyArray<ChangedNotes>, now: Date): ReadonlyArray<ChangedNotes> => runs.filter(({ at }) => now.getTime() - Date.parse(at) < KEEP_MS);

// The runs with the new one. The same run is read more than once.
export const withRun = (runs: ReadonlyArray<ChangedNotes>, found: ReadonlyArray<ChangedNotes>): ReadonlyArray<ChangedNotes> => [
  ...runs.filter(({ at }) => found.every((one) => one.at !== at)),
  ...found,
];

// A note that the disk refused counts again in the next run, with the same copy. So the sum of more than one run is a limit.
export const changedNotesLines = (runs: ReadonlyArray<ChangedNotes>, store: string): ReadonlyArray<string> => {
  if (runs.length === 0) return [];
  const count = runs.reduce((sum, run) => sum + run.count, 0);
  const folders = [...new Set(runs.flatMap((run) => run.folders))].map((folder) => `\`${store}/${folder}\``).join(', ');
  const notes = `${runs.length > 1 ? 'up to ' : ''}${count} ${count === 1 ? 'note' : 'notes'}`;
  return [
    `- **Copies of notes that somebody may have changed: ${notes}** in the last 7 days. The update had to write them again, and a copy of each, as it was, is in ${folders}.`,
  ];
};
