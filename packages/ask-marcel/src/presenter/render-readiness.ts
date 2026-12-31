import { toJsonDocument } from './json-document.ts';
import type { WaitingPluginView } from './render-plugins.ts';

// What the `check` command prints. The presenter does not see the use-cases, so it names the
// shape it renders; the readiness of the use-case fits it.
export type ReadinessView = {
  readonly ready: boolean;
  readonly ownerNow?: { readonly day: string; readonly weekday: string; readonly time: string; readonly zone: string; readonly zoneSource: string };
  readonly setUp: boolean;
  readonly storeSetUp: boolean;
  readonly storeSync: {
    readonly status: string;
    readonly running: boolean;
    readonly background: boolean;
    readonly startedAt: string;
    readonly sources: ReadonlyArray<string>;
    readonly endedAt: string | null;
    readonly exitCode: number | null;
    readonly lastLine: string;
  } | null;
  readonly notCopied?: ReadonlyArray<{ readonly source: string; readonly reason: string }>;
  readonly store: { readonly megabytes: number | null; readonly pruneDays: number | null; readonly keptSkip: ReadonlyArray<string> };
  readonly oldWorkspace: string | null;
  readonly missingTools: ReadonlyArray<string>;
  readonly tools: ReadonlyArray<{ readonly tool: string; readonly path: string; readonly place: string; readonly version: string; readonly command: ReadonlyArray<string> }>;
  readonly missingMemory: ReadonlyArray<string>;
  readonly itemsUnread?: string;
  readonly invalidPlugins: ReadonlyArray<{ readonly file: string; readonly reason: string }>;
  readonly waitingPlugins?: ReadonlyArray<WaitingPluginView>;
  readonly overLimit: ReadonlyArray<{ readonly file: string; readonly size: number; readonly limit: number; readonly unit: string }>;
  readonly noProof: ReadonlyArray<string>;
  readonly staleFollowUps: ReadonlyArray<{ readonly since: string; readonly row: string }>;
  readonly missingResearchTools: ReadonlyArray<{ readonly plugin: string; readonly command: string }>;
};

// One JSON document: the skill reads `ready`, then asks the owner for each thing that is missing.
export const renderReadiness = (readiness: ReadinessView): string => toJsonDocument(readiness);
