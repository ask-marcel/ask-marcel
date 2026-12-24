import { OLD_STORE_SETTINGS, STORE_SETTINGS } from '../domain/old-names.ts';
import type { SyncWindow } from '../domain/store-sync.ts';
import { jsonFieldsOf } from '../domain/utilities/json-fields.ts';
import type { Files } from './ports/files.ts';

// The settings file of the store. The first command of the sync tool gives it its new name, so until then a store that an
// older version made has the old one.
export const storeSettingsPath = async (files: Files, store: string): Promise<string> => {
  const [path, old] = [`${store}/${STORE_SETTINGS}`, `${store}/${OLD_STORE_SETTINGS}`];
  const current = await files.readText(path);
  if (current.ok) return path;
  const earlier = await files.readText(old);
  return earlier.ok ? old : path;
};

// The window that the store keeps for each update. Undefined: it has none, or the program cannot tell.
export const windowOfStore = async (files: Files, store: string): Promise<SyncWindow | undefined> => {
  const text = await files.readText(await storeSettingsPath(files, store));
  const { since, sinceDays } = jsonFieldsOf(text.ok ? text.value : '');
  if (typeof sinceDays === 'number') return { sinceDays };
  return typeof since === 'string' ? { since } : undefined;
};
