import type { ChangedNotes } from './changed-notes.ts';
import { entryOf } from './changed-notes.ts';
import { jsonFieldsOf } from './utilities/json-fields.ts';

// A prune does not delete an old note or file that somebody changed: ask-marcel-office-sync moves it to `_archive/kept/`. It writes how
// many into `kept_notes` of `.last-update.json`, where the next prune that keeps something puts its own. So `.marcel/kept-notes.json`
// has them for some days, in the form of `.marcel/changed-notes.json`.

// `run`: the start of the prune that kept them. With no `run`, it is the run in `last_run`. An older sync tool does not count.
export const keptNotesOf = (text: string): ReadonlyArray<ChangedNotes> => {
  const { last_run: lastRun, kept_notes: kept } = jsonFieldsOf(text);
  const { run = lastRun } = new Object(kept) as Readonly<Record<string, unknown>>;
  return entryOf(run, kept);
};

// Each prune counts the files that it moved itself. Only one that was killed between two writes can count some of them again.
export const keptNotesLines = (runs: ReadonlyArray<ChangedNotes>, store: string): ReadonlyArray<string> => {
  if (runs.length === 0) return [];
  const count = runs.reduce((sum, run) => sum + run.count, 0);
  const folders = [...new Set(runs.flatMap((run) => run.folders))].map((folder) => `\`${store}/${folder}\``).join(', ');
  return [
    `- **Old files that the clean-up of your copy did not delete: ${count}** in the last 7 days, because somebody changed them, for example with own words. They are in ${folders} now. No clean-up looks there, so delete what you do not need.`,
  ];
};
