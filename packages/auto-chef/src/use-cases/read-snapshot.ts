import type { Result } from '../domain/result.ts';
import { err, ok } from '../domain/result.ts';
import type { DraftShot, MoveShot } from '../domain/snapshot-input.ts';
import { draftOf, movesOf } from '../domain/snapshot-input.ts';
import { jsonFieldsOf } from '../domain/utilities/json-fields.ts';
import type { Files } from './ports/files.ts';
import type { StepError } from './ports/step-error.ts';

// A draft file of a snapshot. `closedAt` is the time when `diff` found the draft sent or deleted, and `missingAt` the
// time when the store did not have it, or null.
export type SnapshotDraft = { readonly shot: DraftShot; readonly closedAt: string | null; readonly missingAt: string | null };

// The snapshot of an earlier run, as `diff` reads it. `takenAt` is NaN when `meta.json` gives no time.
export type Snapshot = {
  readonly stamp: string;
  readonly folder: string;
  readonly signature: string;
  readonly takenAt: number;
  readonly drafts: ReadonlyArray<SnapshotDraft>;
  readonly moves: ReadonlyArray<MoveShot>;
};

const DRAFT_FILE = /^[\da-f]+\.json$/;

// The snapshot folders before the current run, the newest first. A snapshot of this run is not one of them.
const stampsBefore = async (files: Files, root: string, stamp: string): Promise<Result<ReadonlyArray<string>, StepError>> => {
  const entries = await files.listEntries(root);
  if (!entries.ok) return entries.error.kind === 'not-found' ? ok([]) : err({ step: 'readSnapshot', cause: entries.error.kind, message: entries.error.message });
  const earlier = entries.value.map((entry) => entry.name).filter((name) => name < stamp);
  return ok(earlier.toSorted((left, right) => right.localeCompare(left)));
};

// A file that is not there, or that is not JSON, gives no fields.
const fieldsAt = async (files: Files, path: string): Promise<Readonly<Record<string, unknown>>> => {
  const text = await files.readText(path);
  return text.ok ? jsonFieldsOf(text.value) : {};
};

const timeIn = (value: unknown): string | null => (typeof value === 'string' ? value : null);

// A draft file that cannot be read as a draft is left out: it has no text to compare.
const draftsIn = async (files: Files, folder: string): Promise<ReadonlyArray<SnapshotDraft>> => {
  const names = await files.listFileNames(folder);
  const drafts = await Promise.all((names.ok ? names.value : []).filter((name) => DRAFT_FILE.test(name)).map(async (name) => fieldsAt(files, `${folder}/${name}`)));
  return drafts.flatMap((raw) => {
    const shot = draftOf(raw);
    return shot === undefined ? [] : { shot, closedAt: timeIn(raw.closedAt), missingAt: timeIn(raw.missingAt) };
  });
};

const movesIn = async (files: Files, folder: string): Promise<ReadonlyArray<MoveShot>> => {
  const text = await files.readText(`${folder}/moves.json`);
  return text.ok ? movesOf(text.value) : [];
};

const snapshotIn = async (files: Files, root: string, stamp: string): Promise<Snapshot> => {
  const folder = `${root}/${stamp}`;
  const meta = await fieldsAt(files, `${folder}/meta.json`);
  return {
    stamp,
    folder,
    signature: String(meta.signature ?? ''),
    takenAt: Date.parse(String(meta.takenAt)),
    drafts: await draftsIn(files, folder),
    moves: await movesIn(files, folder),
  };
};

// Each snapshot before the run of `stamp` that `tidy` still keeps (60 days), the newest first.
export const readSnapshots = async (files: Files, home: string, stamp: string): Promise<Result<ReadonlyArray<Snapshot>, StepError>> => {
  const root = `${home}/learn/snapshots`;
  const stamps = await stampsBefore(files, root, stamp);
  return stamps.ok ? ok(await Promise.all(stamps.value.map(async (one) => snapshotIn(files, root, one)))) : stamps;
};
