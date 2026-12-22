import type { DraftShot } from './snapshot-input.ts';

// A draft that a run proposed and that no earlier `diff` found sent or deleted. A later run can update the same draft:
// the newest copy gives the text to compare, and `folders` names each snapshot that has a copy, the newest first.
export type OpenDraft = {
  readonly shot: DraftShot;
  readonly signature: string;
  readonly takenAt: number;
  readonly isOfLastRun: boolean;
  readonly folders: ReadonlyArray<string>;
};

export type SnapshotCopies = {
  readonly folder: string;
  readonly signature: string;
  readonly takenAt: number;
  readonly drafts: ReadonlyArray<{ readonly shot: DraftShot; readonly closedAt: string | null }>;
};

// The open drafts of the snapshots (the newest first), one entry for each draft id. A draft that a `diff` of this run
// closed (`closedAt` is not before `runStart`) is still open here: a second `diff` of one run gives the same facts.
// An older snapshot with no time is left out: without it, nobody can say which sent mail came after the draft.
export const openDraftsOf = (snapshots: ReadonlyArray<SnapshotCopies>, runStart: number): ReadonlyArray<OpenDraft> => {
  const copies = snapshots.flatMap((from) => (Number.isNaN(from.takenAt) ? [] : from.drafts.map((draft) => ({ from, ...draft }))));
  const byId = Map.groupBy(copies, ({ shot }) => shot.id)
    .values()
    .toArray();
  return byId.flatMap((copiesOfDraft) => {
    const newest = copiesOfDraft.at(0);
    if (newest === undefined || (newest.closedAt !== null && Date.parse(newest.closedAt) < runStart)) return [];
    const { from, shot } = newest;
    const folders = copiesOfDraft.map((copy) => copy.from.folder);
    return { shot, signature: from.signature, takenAt: from.takenAt, isOfLastRun: from === snapshots[0], folders };
  });
};
