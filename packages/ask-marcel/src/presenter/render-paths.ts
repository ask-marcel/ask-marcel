import { toJsonDocument } from './json-document.ts';

// What the `paths` command prints. The presenter does not see the use-cases, so it names the shape it renders.
export type PathsView = {
  readonly version: string;
  readonly ownerNow?: { readonly day: string; readonly weekday: string; readonly time: string; readonly zone: string; readonly zoneSource: string };
  readonly weekdays?: Readonly<Record<string, string>>;
  readonly tools: ReadonlyArray<{ readonly tool: string; readonly path: string; readonly place: string; readonly version: string; readonly command: ReadonlyArray<string> }>;
  readonly missing: ReadonlyArray<string>;
  // A newer version of Ask Marcel that the owner did not hear about yet.
  readonly update?: string;
  // The background update switched itself off, and the owner did not hear about it yet.
  readonly background?: string;
};

// One JSON document: an agent reads the absolute path of each tool and starts it with no PATH.
export const renderPaths = (paths: PathsView): string => toJsonDocument(paths);
