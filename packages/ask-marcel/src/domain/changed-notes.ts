import { dayBefore, isDay } from './calendar-day.ts';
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

// A prune deletes a folder of `_archive/` by the day in its name: "2026-12-08", or "2026-12-08-2" for the second one of that day.
const keptLine = (folders: ReadonlyArray<string>, days: number): string => {
  const [first = '', ...others] = [...new Set(folders.map((folder) => folder.slice('_archive/'.length, '_archive/2026-12-08'.length)).filter((day) => isDay(day)))].toSorted(
    (a, b) => a.localeCompare(b)
  );
  if (first === '') return '';
  const until = dayBefore(new Date(first), -days);
  return ` Your copy keeps only the last ${days} days, so ${others.length === 0 ? 'they' : 'the oldest of them'} stay there until ${until}. Take your own words out before.`;
};

// `limit`: the days that the copy keeps, when the owner chose a limit.
// A note that the disk refused counts again in the next run, with the same copy. So the sum of more than one run is a limit.
export const changedNotesLines = (runs: ReadonlyArray<ChangedNotes>, store: string, limit?: number): ReadonlyArray<string> => {
  if (runs.length === 0) return [];
  const count = runs.reduce((sum, run) => sum + run.count, 0);
  const names = [...new Set(runs.flatMap((run) => run.folders))];
  const folders = names.map((folder) => `\`${store}/${folder}\``).join(', ');
  const notes = `${runs.length > 1 ? 'up to ' : ''}${count} ${count === 1 ? 'note' : 'notes'}`;
  return [
    `- **Copies of notes that somebody may have changed: ${notes}** in the last 7 days. The update had to write them again, and a copy of each, as it was, is in ${folders}.${limit === undefined ? '' : keptLine(names, limit)}`,
  ];
};
