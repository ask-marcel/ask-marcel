import { toJsonDocument } from './json-document.ts';

// What the `diff` command prints. `snapshot` is null when no earlier run kept a snapshot. `notCompared`: the drafts that
// `diff` can say nothing about, when there is one.
type NotComparedView = { readonly id: string; readonly subject: string; readonly why: string };
export type DiffView = { readonly snapshot: string | null; readonly facts: number; readonly factsFile: string; readonly notCompared?: ReadonlyArray<NotComparedView> };

export const renderDiff = (summary: DiffView): string => toJsonDocument(summary);
