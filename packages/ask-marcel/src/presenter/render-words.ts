import { toJsonDocument } from './json-document.ts';

// What the `words` command prints. The presenter does not see the use-cases, so it names the shapes it renders.
export type WordsView = {
  readonly file: string;
  readonly words: number;
  readonly left: number;
  readonly notes: number;
  readonly mayAsk: boolean;
  readonly found: ReadonlyArray<{ readonly word: string; readonly notes: number; readonly note: string; readonly meaning: string | null }>;
};
export const renderWords = (view: WordsView): string => toJsonDocument(view);

// What `words --input` prints: how many operations are done, and why each other one is refused.
export type WordsInputView = {
  readonly file: string;
  readonly words: number;
  readonly done: number;
  readonly refused: ReadonlyArray<{ readonly at: number; readonly why: string }>;
};
export const renderWordsInput = (view: WordsInputView): string => toJsonDocument(view);
