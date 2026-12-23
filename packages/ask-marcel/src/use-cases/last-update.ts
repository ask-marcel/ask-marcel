import { isTime } from '../domain/run-state.ts';
import { jsonFieldsOf } from '../domain/utilities/json-fields.ts';
import type { Files } from './ports/files.ts';

// The start of the last full update that got to its end (`at`, ask-marcel-office-sync `docs/change-file.md`). An update that
// stopped does not change it, and neither does a copy of some sources.
export const lastUpdateOf = async (files: Files, store: string): Promise<string | undefined> => {
  const text = await files.readText(`${store}/.last-update.json`);
  const { at } = jsonFieldsOf(text.ok ? text.value : '');
  return isTime(at) ? new Date(at).toISOString() : undefined;
};
