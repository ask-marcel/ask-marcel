import { OLD_STORE_SETTINGS, STORE_SETTINGS } from '../domain/old-names.ts';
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
