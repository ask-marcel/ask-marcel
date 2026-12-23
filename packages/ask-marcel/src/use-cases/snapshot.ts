import type { Result } from '../domain/result.ts';
import { err, ok } from '../domain/result.ts';
import { runStamp } from '../domain/run-stamp.ts';
import type { SnapshotInput } from '../domain/snapshot-input.ts';
import { draftFileName, parseSnapshotInput } from '../domain/snapshot-input.ts';
import type { Clock } from './ports/clock.ts';
import type { Files } from './ports/files.ts';
import type { Logger } from './ports/logger.ts';
import type { StepError } from './ports/step-error.ts';
import { readCollect } from './read-collect.ts';
import { writeFiles } from './write-files.ts';

export type SnapshotSummary = { readonly stamp: string; readonly drafts: number; readonly moves: number; readonly folder: string };
export type SnapshotDeps = { readonly files: Files; readonly clock: Clock; readonly logger: Logger; readonly home: string };

// Takes the JSON that `collect` printed (the folder is named after the run) and the input file of the skill.
export type Snapshot = (collectFile: string, inputFile: string) => Promise<Result<SnapshotSummary, StepError>>;

const refuse = (cause: string, message: string): Result<never, StepError> => err({ step: 'snapshot', cause, message });

const readInput = async (files: Files, path: string): Promise<Result<SnapshotInput, StepError>> => {
  const text = await files.readText(path);
  if (!text.ok) return err({ step: 'readInput', cause: text.error.kind, message: text.error.message });
  const input = parseSnapshotInput(text.value);
  return input.ok ? input : refuse('invalid-input', `${path}: ${input.error.message}`);
};

// Two drafts with one file name would leave one draft out of the snapshot: the file count must be the draft count.
const clashOf = (input: SnapshotInput): string | undefined => {
  const names = input.drafts.map((draft) => draftFileName(draft.id));
  const clash = names.find((name, index) => names.indexOf(name) !== index);
  if (clash === undefined) return undefined;
  const ids = input.drafts.filter((draft) => draftFileName(draft.id) === clash).map((draft) => draft.id);
  return `two drafts give the file name ${clash}: ${ids.join(', ')}`;
};

const json = (value: unknown): string => `${JSON.stringify(value, undefined, 2)}\n`;

// A second snapshot in the same run writes the same files again: the last one wins.
const keep = async (deps: SnapshotDeps, folder: string, input: SnapshotInput): Promise<Result<undefined, StepError>> =>
  writeFiles(deps.files, 'snapshot', [
    ...input.drafts.map((draft) => [`${folder}/${draftFileName(draft.id)}`, json(draft)] as const),
    [`${folder}/moves.json`, json(input.moves)],
    [`${folder}/meta.json`, json({ signature: input.signature, takenAt: deps.clock.now().toISOString() })],
  ]);

export const createSnapshot =
  (deps: SnapshotDeps): Snapshot =>
  async (collectFile, inputFile) => {
    const collected = await readCollect(deps.files, collectFile);
    if (!collected.ok) return collected;
    const input = await readInput(deps.files, inputFile);
    if (!input.ok) return input;
    const clash = clashOf(input.value);
    if (clash !== undefined) return refuse('name-clash', clash);
    const stamp = runStamp(new Date(collected.value.record.startedAt));
    const folder = `${deps.home}/learn/snapshots/${stamp}`;
    const kept = await keep(deps, folder, input.value);
    if (!kept.ok) return kept;
    deps.logger.info('learn.snapshot', { drafts: input.value.drafts.length, moves: input.value.moves.length });
    return ok({ stamp, drafts: input.value.drafts.length, moves: input.value.moves.length, folder });
  };
