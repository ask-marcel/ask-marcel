import type { Result } from '../domain/result.ts';
import { err, ok } from '../domain/result.ts';
import type { PruneSetting } from '../domain/store-prune.ts';
import { parsePruneSetting } from '../domain/store-prune.ts';
import type { Files } from './ports/files.ts';
import type { StepError } from './ports/step-error.ts';

export const pruneSettingPath = (home: string): string => `${home}/store-prune.json`;

// No setting file: the store has no size limit. A setting that cannot be read stops the step: with no limit, a pruned
// mail would look like a change of the owner.
export const readPruneSetting = async (files: Files, home: string): Promise<Result<PruneSetting | undefined, StepError>> => {
  const path = pruneSettingPath(home);
  const text = await files.readText(path);
  if (!text.ok) return text.error.kind === 'not-found' ? ok(undefined) : err({ step: 'readPruneSetting', cause: text.error.kind, message: text.error.message });
  const setting = parsePruneSetting(text.value);
  return setting.ok ? setting : err({ step: 'readPruneSetting', cause: 'invalid-setting', message: `cannot read the prune setting in ${path}: ${setting.error.message}` });
};
