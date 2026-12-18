import { toJsonDocument } from './json-document.ts';

// What the `reading` command prints. The presenter does not see the use-cases, so it names the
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

export const renderReading = (summary: ReadingView): string => toJsonDocument(summary);
