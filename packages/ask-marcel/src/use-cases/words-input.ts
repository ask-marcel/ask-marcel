import { renderAsked } from '../domain/asked-words.ts';
import { dayBefore } from '../domain/calendar-day.ts';
import type { Result } from '../domain/result.ts';
import { err, ok } from '../domain/result.ts';
import { meaningProblem, plainNote, wordKey } from '../domain/special-words.ts';
import { isTechnicalFile } from '../domain/store-files.ts';
import type { RefusedWord } from '../domain/word-list.ts';
import { applyWordOps } from '../domain/word-list.ts';
import type { WordOp } from '../domain/word-ops.ts';
import { parseWordOps } from '../domain/word-ops.ts';
import { updateTable } from './kept-table.ts';
import type { StepError } from './ports/step-error.ts';
import type { WordsDeps } from './words-place.ts';
import { askedPath, GLOSSARY_TABLE, readAsked, STEP } from './words-place.ts';

export type WordsInputSummary = { readonly file: string; readonly words: number; readonly done: number; readonly refused: ReadonlyArray<RefusedWord> };

// Why the note does not explain the word. The meaning must be there in the same words: the run gives no meaning of its own.
const problemOf = async ({ files, storeFolder }: WordsDeps, op: Extract<WordOp, { op: 'meaning' }>): Promise<string | undefined> => {
  if (isTechnicalFile(op.note)) return 'the sync tool writes this file for itself: name the note that explains the word';
  const note = await files.readText(`${storeFolder}/${op.note}`);
  if (!note.ok) return 'the copy has no such note';
  return meaningProblem(plainNote(note.value), op.word, op.meaning);
};

const problemsOf = async (deps: WordsDeps, ops: ReadonlyArray<WordOp>): Promise<ReadonlyMap<WordOp, string>> => {
  const problems = new Map<WordOp, string>();
  for (const op of ops) {
    const problem = op.op === 'meaning' ? await problemOf(deps, op) : undefined;
    if (problem !== undefined) problems.set(op, problem);
  }
  return problems;
};

// Does the operations of the file on the glossary. Each one is done or refused, and `refused` says why.
export const applyWordsInput = async (deps: WordsDeps, inputFile: string): Promise<Result<WordsInputSummary, StepError>> => {
  const { files, home } = deps;
  const input = await files.readText(inputFile);
  if (!input.ok) return err({ step: STEP, cause: input.error.kind, message: input.error.message });
  const ops = parseWordOps(input.value);
  if (!ops.ok) return err({ step: STEP, cause: 'invalid-operation', message: ops.error });
  const asked = await readAsked(deps);
  if (!asked.ok) return asked;
  const [problems, today] = [await problemsOf(deps, ops.value), dayBefore(deps.clock.now(), 0)];
  // The day of the question first: when it cannot be written, nothing is changed.
  const now = ops.value.filter(({ op }) => op === 'asked').map(({ word }) => [wordKey(word), today] as const);
  const written = now.length === 0 ? ok(undefined) : await files.writeText(askedPath(home), renderAsked({ ...asked.value, ...Object.fromEntries(now) }));
  if (!written.ok) return err({ step: STEP, cause: written.error.kind, message: written.error.message });
  const after: { refused: ReadonlyArray<RefusedWord> } = { refused: [] };
  const updated = await updateTable({ files, home, spec: GLOSSARY_TABLE }, (book) => {
    const applied = applyWordOps(book, ops.value, { today, problems });
    after.refused = applied.refused;
    return applied.book;
  });
  if (!updated.ok) return updated;
  const counts = { words: updated.value.book.rows.length, done: ops.value.length - after.refused.length };
  deps.logger.info('words.changed', { ...counts, refused: after.refused.length });
  return ok({ file: `${home}/${GLOSSARY_TABLE.file}`, ...counts, refused: after.refused });
};
