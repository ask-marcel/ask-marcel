import { toJsonDocument } from './json-document.ts';

// What the `reading` and `reading-check` commands print. The presenter does not see the use-cases, so it names the
// shapes it renders; the summaries of the use-cases fit them.
export type ReadingView = {
  readonly stamp: string;
  readonly baseline: boolean;
  readonly folder: string;
  readonly items: number;
  readonly toRead: number;
  readonly skipped: number;
  readonly resaves: number;
  readonly carried: number;
  readonly overCap: number;
  readonly lostPruned: number;
  // The pack files: the skill gives each one to one reader (agents/reader.md).
  readonly packs: ReadonlyArray<string>;
};

export type ReadingCheckView = {
  readonly folder: string;
  readonly toRead: number;
  readonly read: number;
  readonly notRead: number;
  readonly attachmentsToRead: number;
  // The retry packs of the first check: one new reader for each, then `reading-check` again.
  readonly retryPacks: ReadonlyArray<string>;
  readonly verdictsFile: string;
};

export const renderReading = (summary: ReadingView): string => toJsonDocument(summary);

export const renderReadingCheck = (summary: ReadingCheckView): string => toJsonDocument(summary);
