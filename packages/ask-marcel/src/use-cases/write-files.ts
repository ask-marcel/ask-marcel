import type { Result } from '../domain/result.ts';
import { err, ok } from '../domain/result.ts';
import type { Files } from './ports/files.ts';
import type { StepError } from './ports/step-error.ts';

// Writes the files in their order and stops at the first error: a file later in the list is never
// written after a failure (the state file of `done` comes last for that reason).
export const writeFiles = async (files: Files, step: string, writes: ReadonlyArray<readonly [string, string]>): Promise<Result<undefined, StepError>> => {
  for (const [path, text] of writes) {
    const written = await files.writeText(path, text);
    if (!written.ok) return err({ step, cause: written.error.kind, message: written.error.message });
  }
  return ok(undefined);
};
