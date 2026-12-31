import { toJsonDocument } from './json-document.ts';

// What the `update` command prints. The presenter does not see the use-cases, so it names the shape it renders.
export type UpdateView = {
  readonly installed: string;
  readonly newest: string | null;
  readonly isNewer: boolean;
  readonly page: string;
  readonly zip: string | null;
  // What the user does to get the newer version, in order. Empty when there is none.
  readonly steps: ReadonlyArray<string>;
  readonly checks: 'on' | 'off';
  readonly checkedOn: string | null;
  // Only with `--now`: GitHub answered now.
  readonly looked?: boolean;
};

export const renderUpdate = (update: UpdateView): string => toJsonDocument(update);

// `update --line`: a scheduled run adds the line to its last message. Null: it says nothing.
export const renderUpdateLine = (update: { readonly line: string | null }): string => toJsonDocument(update);

// `update --ask`: a run with the owner asks this question at its end. Null: it says nothing.
export const renderUpdateQuestion = (update: { readonly question: UpdateView | null }): string => toJsonDocument(update);
