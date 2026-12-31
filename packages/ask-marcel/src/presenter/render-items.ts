import { toJsonDocument } from './json-document.ts';

// What the `items` command prints: the changes of an operations file, or the open items. The presenter does not see
// the use-cases, so it names the shapes it renders.
export type ItemsView =
  | { readonly file: string; readonly changes: ReadonlyArray<{ readonly op: string; readonly id: number; readonly result: string }>; readonly open: number }
  | { readonly file: string; readonly items: ReadonlyArray<object>; readonly noDeadlineYet?: ReadonlyArray<number> };

export const renderItems = (view: ItemsView): string => toJsonDocument(view);

type DatedItem = { readonly id: number; readonly deadline?: string | null };

// The open items. `noDeadlineYet` names all of them while none says if it has a deadline (null counts as said): the items of an older
// version. The run then looks for their deadlines, one time.
export const renderOpenItems = (view: { readonly file: string; readonly items: ReadonlyArray<DatedItem> }): string => {
  const isNew = view.items.length > 0 && view.items.every((item) => item.deadline === undefined);
  return renderItems({ ...view, ...(isNew && { noDeadlineYet: view.items.map(({ id }) => id) }) });
};
