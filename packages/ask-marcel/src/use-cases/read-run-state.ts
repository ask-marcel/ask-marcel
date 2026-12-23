import type { Result } from '../domain/result.ts';
import { err, ok } from '../domain/result.ts';
import type { RunState } from '../domain/run-state.ts';
import { parseRunState } from '../domain/run-state.ts';
import type { Files } from './ports/files.ts';
import type { StepError } from './ports/step-error.ts';

// No state file: the first run. A state file that cannot be read stops the run: a new baseline would hide news.
export const readRunState = async (files: Files, home: string): Promise<Result<RunState | undefined, StepError>> => {
  const path = `${home}/state.json`;
  const text = await files.readText(path);
  if (!text.ok && text.error.kind === 'not-found') return ok(undefined);
  const state = text.ok ? parseRunState(text.value) : text;
  return state.ok ? state : err({ step: 'readState', cause: 'invalid-state', message: `cannot read the cursor in ${path}: ${state.error.message}` });
};
