import type { NoteRow } from './late-source.ts';
import { itemTimeOf } from './late-source.ts';
import { frontMatterOf } from './write-log.ts';

// Version 0.3.0 of the sync tool mixed two teams with one name in one folder. Version 0.4.0 reads the second one again into a
// folder of its own, and its older notes stay in the first folder. So an old post comes a second time.

const ID = /^\w+_id: "?([^"]+)"?$/;
export const idsOf = (note: string): ReadonlySet<string> => new Set(frontMatterOf(note).flatMap((line) => ID.exec(line)?.[1] ?? []));

// A note that the first folder kept: its ids (of the source, and of the item), and the last time that it gives.
export type KeptNote = { readonly ids: ReadonlySet<string>; readonly time: string | undefined };
export const keptNoteOf = (note: string): KeptNote => ({ ids: idsOf(note), time: itemTimeOf(note) });

// Did the first folder have this item, as it is now, before the last plan? `rows`: what the change files say about the new note.
// In any doubt the item is news: no row, no time, no kept note, or a later answer than the kept note has.
export const isToldBefore = (rows: ReadonlyArray<NoteRow>, note: string, kept: ReadonlyArray<KeptNote>, lastStart: number): boolean => {
  const itemTime = itemTimeOf(note);
  const isOld = ({ kind, key, when }: NoteRow): boolean => {
    // A time that is not known is no number, so it comes before no other one.
    const [at, before] = [String(when), kept.find(({ ids }) => key !== undefined && ids.has(key))?.time ?? ''];
    const last = Math.max(Date.parse(at), Date.parse(itemTime ?? at));
    return kind === 'added' && last < lastStart && last <= Date.parse(before);
  };
  return rows.length > 0 && rows.every((row) => isOld(row));
};
