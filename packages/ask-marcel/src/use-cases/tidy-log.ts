import type { Result } from '../domain/result.ts';
import { err, ok } from '../domain/result.ts';
import { readToOf } from '../domain/read-border.ts';
import { writeTimeOf } from '../domain/write-log.ts';
import type { Files } from './ports/files.ts';
import type { StepError } from './ports/step-error.ts';
import { readRunState } from './read-run-state.ts';
import type { ExpiredRows } from './tidy-learn.ts';

const LOG = 'writes.jsonl';

// `changes` reads only the lines of the write log after the cursor, and after a small fetch those from its border on
// (`read-border.ts`): tidy keeps those and nothing else.
// With no cursor yet, every line stays. A line with no time is never after the cursor.
export const trimWriteLog = async (files: Files, home: string): Promise<Result<ReadonlyArray<ExpiredRows>, StepError>> => {
  const state = await readRunState(files, home);
  const text = await files.readText(`${home}/${LOG}`);
  if (!state.ok || state.value === undefined || !text.ok) return state.ok ? ok([]) : state;
  const border = readToOf(state.value);
  const lines = text.value.split('\n').filter((line) => line !== '');
  const kept = lines.filter((line) => writeTimeOf(line) > border);
  if (kept.length === lines.length) return ok([]);
  const written = await files.writeText(`${home}/${LOG}`, kept.map((line) => `${line}\n`).join(''));
  return written.ok ? ok([{ file: LOG, rows: lines.length - kept.length }]) : err({ step: 'tidyLog', cause: written.error.kind, message: written.error.message });
};
