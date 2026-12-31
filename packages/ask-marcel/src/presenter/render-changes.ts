import { toJsonDocument } from './json-document.ts';

// What the `changes` command prints. The presenter does not see the use-cases, so it names the
// shape it renders; the changes summary of the use-case fits it.
export type ChangesView = {
  readonly stamp: string;
  readonly baseline: boolean;
  readonly nothingNew: boolean;
  readonly since: string;
  readonly news: number;
  readonly owner: number;
  readonly badLines: number;
  readonly ownWrites: number;
  readonly extensionBaseline: number;
  readonly changesFile: string;
  readonly digestFile: string;
  readonly noAccess: number;
  readonly noAccessWhole: number;
  readonly noAccessUnread: number;
  readonly noAccessGap: boolean;
  readonly noAccessFile: string;
  readonly pruned: number;
  readonly emptied?: number;
  readonly inboxFile: string;
  readonly inboxThreads: number | null;
  readonly pluginsChanged: ReadonlyArray<{ readonly name: string; readonly change: string }>;
  readonly alwaysDue: ReadonlyArray<string>;
  readonly failedSources?: ReadonlyArray<string>;
  readonly dueItems?: ReadonlyArray<number>;
};

export const renderChanges = (summary: ChangesView): string => toJsonDocument(summary);
