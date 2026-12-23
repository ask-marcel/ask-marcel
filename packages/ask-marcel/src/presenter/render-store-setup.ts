import { toJsonDocument } from './json-document.ts';

// What the `store-setup` command prints. The window is a first day (`since`) or a count of days (`sinceDays`).
export type StoreSetupView = ({ readonly since: string } | { readonly sinceDays: number }) & {
  readonly ok: boolean;
  readonly startedAt: string;
  readonly seconds: number;
  readonly sources: ReadonlyArray<string>;
  readonly lastLine: string;
  readonly notCopied?: ReadonlyArray<{ readonly source: string; readonly reason: string }>;
  readonly zoneKept?: string;
  readonly zoneChanged?: string;
};

export const renderStoreSetup = (summary: StoreSetupView): string => toJsonDocument(summary);

// What `store-setup --background` prints at once: the process of the sync, and the record that check reads.
export type StoreSetupStartView = ({ readonly since: string } | { readonly sinceDays: number }) & {
  readonly background: true;
  readonly pid: number;
  readonly startedAt: string;
  readonly sources: ReadonlyArray<string>;
  readonly marker: string;
  readonly zoneKept?: string;
  readonly zoneChanged?: string;
};

export const renderStoreSetupStart = (started: StoreSetupStartView): string => toJsonDocument(started);
