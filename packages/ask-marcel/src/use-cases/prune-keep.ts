import { keepListOf, threadRowsOf } from '../domain/prune-keep.ts';
import type { Result } from '../domain/result.ts';
import { err, ok } from '../domain/result.ts';
import type { Files } from './ports/files.ts';
import type { StepError } from './ports/step-error.ts';

export type KeepListDeps = { readonly files: Files; readonly home: string; readonly store: string };

export type KeepList = { readonly path: string; readonly threads: number };

const STEP = 'writeKeepList';

const failed = (error: { readonly kind: string; readonly message: string }): Result<never, StepError> => err({ step: STEP, cause: error.kind, message: error.message });

// The thread index of the store. No index (no mailbox in the store): no thread to keep.
const readIndex = async (files: Files, path: string): Promise<Result<string, StepError>> => {
  const text = await files.readText(path);
  if (text.ok) return text;
  return text.error.kind === 'not-found' ? ok('') : failed(text.error);
};

// The names of the context files. No context folder: no thread has a context file.
const contextNames = async (files: Files, folder: string): Promise<Result<ReadonlySet<string>, StepError>> => {
  const entries = await files.listEntries(folder);
  if (!entries.ok) return entries.error.kind === 'not-found' ? ok(new Set()) : failed(entries.error);
  return ok(new Set(entries.value.filter((entry) => !entry.isFolder).map((entry) => entry.name)));
};

// Writes `.auto-chef/prune-keep.txt` before each prune: each mail thread with a context file stays.
export const writeKeepList = async (deps: KeepListDeps): Promise<Result<KeepList, StepError>> => {
  const indexPath = `${deps.store}/Mailbox/_meta/threads.jsonl`;
  const index = await readIndex(deps.files, indexPath);
  if (!index.ok) return index;
  const rows = threadRowsOf(index.value);
  if (!rows.ok) return err({ step: STEP, cause: 'invalid-thread-index', message: `line ${rows.error.line} of the thread index cannot be read (${indexPath}): no prune` });
  const names = await contextNames(deps.files, `${deps.home}/context`);
  if (!names.ok) return names;
  const list = keepListOf(rows.value, names.value);
  const path = `${deps.home}/prune-keep.txt`;
  const written = await deps.files.writeText(path, list.text);
  return written.ok ? ok({ path, threads: list.threads }) : failed(written.error);
};
