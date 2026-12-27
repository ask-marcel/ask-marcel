import type { StuckNote } from '../domain/stuck-notes.ts';
import { stuckNotesIn } from '../domain/stuck-notes.ts';
import { lastUpdateOf } from './failed-sources.ts';
import type { Files } from './ports/files.ts';

// The notes that the disk refused in one of the runs before the one that started at `at`. The store keeps the folders of 30 days.
const refusedBefore = async (files: Files, runs: string, at: string): Promise<ReadonlySet<string>> => {
  const listed = await files.listEntries(runs);
  const earlier = listed.ok ? listed.value.filter(({ name }) => name < at.replaceAll(':', '-')) : [];
  // One after the other: there can be hundreds of them.
  const keys = await Array.fromAsync(earlier, async ({ name }) => {
    const text = await files.readText(`${runs}/${name}/problems.jsonl`);
    return text.ok ? stuckNotesIn(text.value).map(({ key }) => key) : [];
  });
  return new Set(keys.flat());
};

// The notes that the disk refused in the last full update and in a run before it.
export const stuckNotes = async (files: Files, store: string): Promise<ReadonlyArray<StuckNote>> => {
  const last = await lastUpdateOf(files, store);
  if (last === undefined) return [];
  const notes = new Map(stuckNotesIn(last.text).map((note) => [note.key, note])).values().toArray();
  if (notes.length === 0) return [];
  const before = await refusedBefore(files, `${store}/_runs`, last.at);
  return notes.filter(({ key }) => before.has(key));
};
