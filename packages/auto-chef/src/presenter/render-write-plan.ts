import { toJsonDocument } from './json-document.ts';

// What `write plan` prints: the batch, its file and its table, and each line that is refused.
export type WritePlanView = {
  readonly batch: string | null;
  readonly file: string | null;
  readonly table: string | null;
  readonly planned: number;
  readonly refused: ReadonlyArray<{ readonly n: number; readonly title: string; readonly reason: string | null }>;
};

export const renderWritePlan = (view: WritePlanView): string => toJsonDocument(view);
