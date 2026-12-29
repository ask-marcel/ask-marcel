import { toJsonDocument } from './json-document.ts';

// What the `new-places` command prints. The presenter does not see the use-cases, so it names the shapes it renders.
export type NewPlacesView =
  | {
      readonly firstLook?: number;
      readonly ask: ReadonlyArray<{ readonly id: string; readonly kind: string; readonly name: string; readonly with: ReadonlyArray<string> }>;
      readonly sitesToTell: number;
      readonly sites: ReadonlyArray<{ readonly id: string; readonly name: string }>;
      readonly parts: ReadonlyArray<string>;
    }
  | { readonly copying: ReadonlyArray<string>; readonly never: ReadonlyArray<string>; readonly startedAt?: string; readonly zoneKept?: string; readonly zoneChanged?: string };

export const renderNewPlaces = (view: NewPlacesView): string => toJsonDocument(view);
