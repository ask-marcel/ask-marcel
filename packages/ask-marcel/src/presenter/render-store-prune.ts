import { toJsonDocument } from './json-document.ts';

// What the `store-prune` command prints. The presenter does not see the use-cases, so it names the shape it renders.
export type StorePruneView = {
  readonly mode: 'dry-run' | 'apply' | 'off';
  readonly days: number | null;
  readonly keepFolders: ReadonlyArray<string>;
  readonly keptThreads: number | null;
  readonly summary: ReadonlyArray<string>;
  readonly setting: { readonly days: number; readonly keepFolders: ReadonlyArray<string> } | null;
};

// One JSON document: the skill shows the lines of ask-marcel-office-sync to the owner before the one yes.
export const renderStorePrune = (summary: StorePruneView): string => toJsonDocument(summary);
