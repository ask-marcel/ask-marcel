import type { Result } from './result.ts';
import { err, ok } from './result.ts';
import { jsonFieldsOf } from './utilities/json-fields.ts';

// `state.json`: the cursor (the end time of the last good collect, or its start for a collect of an older version) and the snapshot of the
// message index at that time, as a path from the `.auto-chef` folder.
export type RunState = { readonly cursor: string; readonly snapshot: string };
export type RunStateError = { readonly message: string };

// The snapshot path goes to a file read, so only a snapshot file of the state folder passes.
const SNAPSHOT = /^state\/messages-\d{4}-\d{2}-\d{2}T\d{2}-\d{2}-\d{2}Z\.jsonl$/;

export const isTime = (value: unknown): value is string => typeof value === 'string' && !Number.isNaN(Date.parse(value));
const isSnapshot = (value: unknown): value is string => typeof value === 'string' && SNAPSHOT.test(value);

export const parseRunState = (text: string): Result<RunState, RunStateError> => {
  const fields = jsonFieldsOf(text);
  if (!isTime(fields.cursor)) return err({ message: 'no cursor time' });
  if (!isSnapshot(fields.snapshot)) return err({ message: 'no snapshot path under state/' });
  return ok({ cursor: new Date(fields.cursor).toISOString(), snapshot: fields.snapshot });
};
