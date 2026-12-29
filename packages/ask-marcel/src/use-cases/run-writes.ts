import type { Result } from '../domain/result.ts';
import { err, ok } from '../domain/result.ts';
import type { AskedWrite } from '../domain/write-ops.ts';
import { parseWriteOps } from '../domain/write-ops.ts';
import type { Files } from './ports/files.ts';

// The tasks and the calendar drafts that the drafters of a run propose: `<run>/writes/<group>/ops.json`.

type Stop = { readonly cause: string; readonly message: string };

// The writes of one group of the drafters. A group with no `ops.json` has only drafts.
const groupWrites = async (files: Files, path: string): Promise<Result<ReadonlyArray<AskedWrite>, Stop>> => {
  const text = await files.readText(path);
  if (!text.ok) return text.error.kind === 'not-found' ? ok([]) : err({ cause: text.error.kind, message: text.error.message });
  const writes = parseWriteOps(text.value);
  return writes.ok ? writes : err({ cause: 'invalid-ops', message: `${path}: ${writes.error.message}` });
};

export const runWrites = async (files: Files, run: string): Promise<Result<ReadonlyArray<AskedWrite>, Stop>> => {
  const folder = `${run}/writes`;
  const entries = await files.listEntries(folder);
  if (!entries.ok) return entries.error.kind === 'not-found' ? ok([]) : err({ cause: entries.error.kind, message: entries.error.message });
  const writes: AskedWrite[] = [];
  const groups = entries.value.filter((entry) => entry.isFolder);
  for (const group of groups) {
    const found = await groupWrites(files, `${folder}/${group.name}/ops.json`);
    if (!found.ok) return found;
    writes.push(...found.value);
  }
  return ok(writes);
};
