import { toJsonDocument } from './json-document.ts';

// What the `tidy` command prints. The presenter does not see the use-cases, so it names the
// shape it renders; the tidy summary of the use-case fits it.
export type TidyView = {
  readonly deleted: ReadonlyArray<string>;
  readonly moved: ReadonlyArray<{ readonly file: string; readonly to: string; readonly rows: number }>;
  readonly unreadRows: ReadonlyArray<{ readonly file: string; readonly row: string }>;
  readonly expiredArchives: ReadonlyArray<string>;
  readonly expiredRows: ReadonlyArray<{ readonly file: string; readonly rows: number }>;
};

export const renderTidy = (summary: TidyView): string => toJsonDocument(summary);
