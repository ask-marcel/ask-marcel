import type { Result } from './result.ts';
import { err, ok } from './result.ts';
import { isTime, restAsOfIn } from './run-state.ts';
import { jsonFieldsOf } from './utilities/json-fields.ts';

// The fields of a collect summary that `done` reads: was the store updated, when did the collect start and end, and
// did a store sync run then. A summary of an older version has no `storeBusy` (the store was not busy) and no
// `endedAt` (its end is its start). Only a small fetch has `restAsOf`.
export type CollectRecord = { readonly ok: boolean; readonly startedAt: string; readonly endedAt: string; readonly storeBusy: boolean; readonly restAsOf?: string };

export const parseCollectRecord = (text: string): Result<CollectRecord, { readonly message: string }> => {
  const fields = jsonFieldsOf(text);
  if (typeof fields.ok !== 'boolean') return err({ message: 'no ok field' });
  if (!isTime(fields.startedAt)) return err({ message: 'no startedAt time' });
  const startedAt = new Date(fields.startedAt).toISOString();
  const endedAt = isTime(fields.endedAt) ? new Date(fields.endedAt).toISOString() : startedAt;
  return ok({ ok: fields.ok, startedAt, endedAt, storeBusy: fields.storeBusy === true, ...restAsOfIn(fields['restAsOf']) });
};
