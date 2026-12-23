import { toJsonDocument } from './json-document.ts';

// What `write apply` prints: the number of lines in each state, the run id of each write, and each line that is not done.
export type WriteApplyView = {
  readonly batch: string;
  readonly file: string;
  readonly counts: Readonly<Partial<Record<string, number>>>;
  readonly runs: ReadonlyArray<{ readonly n: number; readonly title: string; readonly runId: string }>;
  readonly notDone: ReadonlyArray<{ readonly n: number; readonly title: string; readonly state: string; readonly reason: string | null; readonly runId: string | null }>;
  readonly notLogged: number;
};

export const renderWriteApply = (view: WriteApplyView): string => toJsonDocument(view);
