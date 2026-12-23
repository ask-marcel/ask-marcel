import { toJsonDocument } from './json-document.ts';

// What the `done` command prints. The presenter does not see the use-cases, so it names the
// shape it renders; the done summary of the use-case fits it.
export type DoneView =
  | {
      readonly moved: true;
      readonly cursor: string;
      readonly previousCursor: string | null;
      readonly snapshot: string;
      readonly collectFile: string;
      readonly stateFile: string;
      readonly receiptFile: string;
    }
  | { readonly moved: false; readonly cursor: string | null; readonly previousCursor: string | null; readonly reason: string };

export const renderDone = (summary: DoneView): string => toJsonDocument(summary);
