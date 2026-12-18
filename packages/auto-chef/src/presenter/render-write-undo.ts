import { toJsonDocument } from './json-document.ts';

type LineView = { readonly n: number; readonly title: string; readonly kind: string; readonly state: string; readonly reason: string | null };

// What `write undo` prints: each line with a run id and what its undo puts back, and each line that has no undo.
export type WriteUndoView = {
  readonly batch: string;
  readonly file: string;
  readonly applied: boolean;
  readonly lines: ReadonlyArray<LineView & { readonly runId: string | null; readonly complete: boolean; readonly items: ReadonlyArray<unknown> }>;
  readonly noUndo: ReadonlyArray<LineView & { readonly before: ReadonlyArray<unknown>; readonly changes: ReadonlyArray<unknown> }>;
  readonly notLogged: number;
};

export const renderWriteUndo = (view: WriteUndoView): string => toJsonDocument(view);
