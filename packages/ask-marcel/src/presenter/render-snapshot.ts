import { toJsonDocument } from './json-document.ts';

// What the `snapshot` command prints. The presenter does not see the use-cases, so it names the shape it renders.
export type SnapshotView = { readonly stamp: string; readonly drafts: number; readonly moves: number; readonly folder: string };

export const renderSnapshot = (summary: SnapshotView): string => toJsonDocument(summary);
