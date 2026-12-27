import { toJsonDocument } from './json-document.ts';

// What the `people` command prints: counts only, no person. The presenter does not see the use-cases, so it names the
// shape it renders.
export type PeopleView = {
  readonly file: string;
  readonly people: number;
  readonly added: number;
  readonly left: number;
  readonly counted: boolean;
  readonly lookedUp: number;
  readonly noPerson: number;
  readonly stopped: string | null;
};

export const renderPeople = (view: PeopleView): string => toJsonDocument(view);
