import type { StuckNote } from '../domain/stuck-notes.ts';
import { stuckNotesIn } from '../domain/stuck-notes.ts';
import { lastUpdateOf } from './failed-sources.ts';
import type { Files } from './ports/files.ts';

// The notes that the disk refused in these runs. One after the other: there can be hundreds of them.
const refusedIn = async (files: Files, runs: string, names: ReadonlyArray<string>): Promise<ReadonlyArray<StuckNote>> => {
  const found = await Array.fromAsync(names, async (name) => {
    const text = await files.readText(`${runs}/${name}/problems.jsonl`);
    return text.ok ? stuckNotesIn(text.value) : [];
  });
  return found.flat();
};

// The notes that the disk refused in the last full update and in a run before it. The sync tool counts its days in UTC and asks for a note
// that it gave up one time a day, so for the rest of that day no other update names the note. The store keeps the runs of 30 days.
export const stuckNotes = async (files: Files, store: string): Promise<ReadonlyArray<StuckNote>> => {
  const last = await lastUpdateOf(files, store);
  if (last === undefined) return [];
  const runs = `${store}/_runs`;
  const listed = await files.listEntries(runs);
  const stamp = last.at.replaceAll(':', '-');
  const names = listed.ok ? listed.value.map(({ name }) => name).filter((name) => name < stamp) : [];
  const isToday = (name: string): boolean => name.startsWith(stamp.slice(0, 'YYYY-MM-DD'.length));
  const sameDay = await refusedIn(
    files,
    runs,
    names.filter((name) => isToday(name))
  );
  const rows = [...sameDay.filter(({ isGivenUp }) => isGivenUp), ...stuckNotesIn(last.text)];
  const notes = new Map(rows.map((note) => [note.key, note])).values().toArray();
  // A note that the sync tool gave up failed in three runs.
  if (notes.every(({ isGivenUp }) => isGivenUp)) return notes;
  const earlier = names.filter((name) => !isToday(name));
  const before = new Set([...sameDay, ...(await refusedIn(files, runs, earlier))].map(({ key }) => key));
  return notes.filter(({ key, isGivenUp }) => isGivenUp || before.has(key));
};
