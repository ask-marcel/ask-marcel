import { toJsonDocument } from './json-document.ts';

// What the `collect` command prints. The presenter does not see the use-cases, so it names the
// shape it renders; the collect summary of the use-case fits it.
export type CollectView = {
  readonly ok: boolean;
  readonly startedAt: string;
  readonly endedAt: string;
  readonly storeBusy: boolean;
  readonly sources: ReadonlyArray<{ readonly source: string; readonly status: 'done' | 'failed' | 'busy'; readonly seconds: number; readonly reason?: string }>;
  readonly pluginSeconds?: number;
  readonly agentPlugins: ReadonlyArray<string>;
  readonly waitingPlugins?: ReadonlyArray<{ readonly name: string; readonly why: string; readonly files: ReadonlyArray<string> }>;
  readonly restingPlugins?: ReadonlyArray<{ readonly name: string; readonly dataOf: string | null; readonly next: string; readonly isStopped: boolean }>;
  // The check of the sign-in before the sources.
  readonly signIn?:
    | { readonly status: 'ok'; readonly renewed: boolean; readonly endsAt: string | null }
    | { readonly status: 'needs-owner' | 'needs-browser' | 'not-checked'; readonly reason: string };
  readonly zoneKept?: string;
  readonly zoneChanged?: string;
  readonly restAsOf?: string;
};

export const renderCollect = (summary: CollectView): string => toJsonDocument(summary);
