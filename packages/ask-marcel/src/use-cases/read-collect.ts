import type { CollectRecord } from '../domain/collect-record.ts';
import { parseCollectRecord } from '../domain/collect-record.ts';
import type { Result } from '../domain/result.ts';
import { err, ok } from '../domain/result.ts';
import type { Files } from './ports/files.ts';
import type { StepError } from './ports/step-error.ts';

// The JSON that `collect` printed, as `changes` and `done` read it: the record and the text as it is.
export type Collected = { readonly record: CollectRecord; readonly text: string };

export const readCollect = async (files: Files, path: string): Promise<Result<Collected, StepError>> => {
  const text = await files.readText(path);
  if (!text.ok) return err({ step: 'readCollect', cause: text.error.kind, message: text.error.message });
  const record = parseCollectRecord(text.value);
  return record.ok
    ? ok({ record: record.value, text: text.value })
    : err({ step: 'readCollect', cause: 'invalid-collect', message: `${path} is not a collect summary: ${record.error.message}` });
};
