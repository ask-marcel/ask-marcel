import { idKey } from '../domain/id-key.ts';
import type { Result } from '../domain/result.ts';
import { err, ok } from '../domain/result.ts';
import type { Files } from './ports/files.ts';
import type { Logger } from './ports/logger.ts';
import type { StepError } from './ports/step-error.ts';

// The context file of a mail thread: its path, and whether the file is there. The agent reads and writes the file
// itself; this command writes nothing and makes no folder.
export type ContextFile = { readonly path: string; readonly exists: boolean };

export type ContextFileDeps = { readonly files: Files; readonly logger: Logger; readonly contextFolder: string };

export type GetContextFile = (thread: string) => Promise<Result<ContextFile, StepError>>;

export const createContextFile =
  (deps: ContextFileDeps): GetContextFile =>
  async (thread) => {
    const name = `${idKey(thread)}.md`;
    const entries = await deps.files.listEntries(deps.contextFolder);
    // No context folder: no thread has a context file yet.
    if (!entries.ok && entries.error.kind !== 'not-found') return err({ step: 'contextFile', cause: entries.error.kind, message: entries.error.message });
    const exists = entries.ok && entries.value.some((entry) => entry.name === name && !entry.isFolder);
    // The log names no id of a thread.
    deps.logger.info('context.file', { exists });
    return ok({ path: `${deps.contextFolder}/${name}`, exists });
  };
