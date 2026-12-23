import { toJsonDocument } from './json-document.ts';

// What the `items` command prints: the changes of an operations file, or the open items. The presenter does not see
// the use-cases, so it names the shapes it renders.
export type ItemsView =
  | { readonly file: string; readonly changes: ReadonlyArray<{ readonly op: string; readonly id: number; readonly result: string }>; readonly open: number }
  | { readonly file: string; readonly items: ReadonlyArray<object> };

export const renderItems = (view: ItemsView): string => toJsonDocument(view);
