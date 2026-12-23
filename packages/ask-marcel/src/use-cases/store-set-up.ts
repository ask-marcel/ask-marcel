import { hasSource } from '../domain/store-sources.ts';
import { chosenSources } from './first-copy.ts';
import type { Files } from './ports/files.ts';

// A store with no source is set up too when the sync tool has a list of what the owner asked for: each update goes on with it.
// A store folder that is not there, or that cannot be listed, is not set up.
export const isStoreSetUp = async (files: Files, store: string): Promise<boolean> => {
  const entries = await files.listEntries(store);
  if (entries.ok && hasSource(entries.value)) return true;
  const chosen = await chosenSources({ files, store });
  return chosen !== undefined && chosen.missing.length + chosen.refused.length > 0;
};
