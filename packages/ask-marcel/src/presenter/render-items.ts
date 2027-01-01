import { askDeadlines } from '../domain/ask-deadlines.ts';
import { toJsonDocument } from './json-document.ts';

// What the `items` command prints: the changes of an operations file, or the open items. The presenter does not see
// the use-cases, so it names the shapes it renders.
export type ItemsView =
  | { readonly file: string; readonly changes: ReadonlyArray<{ readonly op: string; readonly id: number; readonly result: string }>; readonly open: number }
  | { readonly file: string; readonly items: ReadonlyArray<object>; readonly noDeadlineYet?: ReadonlyArray<number>; readonly noDeadlineLeft?: number };

export const renderItems = (view: ItemsView): string => toJsonDocument(view);

type DatedItem = { readonly id: number; readonly due?: string | null; readonly deadline?: string | null };

// The open items, with the ones whose deadline the run looks for now (`ask-deadlines.ts`). `today`: the day of the owner.
export const renderOpenItems = (view: { readonly file: string; readonly items: ReadonlyArray<DatedItem> }, today = new Date().toISOString().slice(0, 10)): string =>
  renderItems({ ...view, ...askDeadlines(view.items, today) });
