import { hasSource } from '../domain/store-sources.ts';
import type { Files } from './ports/files.ts';

// A store folder that is not there, or that cannot be listed, is not set up.
export const isStoreSetUp = async (files: Files, store: string): Promise<boolean> => {
  const entries = await files.listEntries(store);
  return entries.ok && hasSource(entries.value);
};
