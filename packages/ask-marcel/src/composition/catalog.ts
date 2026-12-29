import index from '../../../../catalog/index.json' with { type: 'json' };
import type { CatalogPlugin } from '../domain/catalog-text.ts';

// The catalogue of this version: the list is inside the program, so nothing is downloaded and no file on the disk can change it.
export const CATALOG: ReadonlyArray<CatalogPlugin> = index.plugins.map(({ name, title, gets, reads, changes, hasTable, text }) => ({
  name,
  title,
  gets,
  reads,
  changes,
  hasTable,
  text,
}));
