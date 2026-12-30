import { toJsonDocument } from './json-document.ts';

// What the `plugins` command prints. The presenter does not see the use-cases, so it names the
// shape it renders; the plugin list of the use-case fits it.
export type PluginListView = {
  // Each plugin file of the plugins folder: the folder makes a plugin on. `hash` goes back in the receipt of the run.
  readonly plugins: ReadonlyArray<{
    readonly name: string;
    readonly kind: string;
    readonly rules: string;
    readonly hash: string;
    readonly proof: string | null;
    readonly always?: boolean;
  }>;
  readonly invalid: ReadonlyArray<{ readonly file: string; readonly reason: string }>;
  // The research tools for the researcher agent: each with the text of its Research section.
  readonly research: ReadonlyArray<{ readonly name: string; readonly kind: string; readonly research: string }>;
  // The rule plugins: each with its steps, the text of its Rules section and of its Map section (or null).
  readonly rules: ReadonlyArray<{ readonly name: string; readonly steps: ReadonlyArray<string>; readonly rules: string; readonly map: string | null }>;
  // The rule and agent plugins with no Proof line.
  readonly noProof: ReadonlyArray<string>;
  // The plugins that wait for the owner's yes: they are in no other list.
  readonly waiting?: ReadonlyArray<WaitingPluginView>;
  // The plugins that got a no for the text that they have now, with the time of it.
  readonly refused?: ReadonlyArray<RefusedPluginView & { readonly at: string }>;
};

export type RefusedPluginView = { readonly name: string; readonly kind: string };

// `files`: what the yes covers (a new plugin), or what changed since the yes.
// `warning`: the command names no program file that the yes can cover.
export type WaitingPluginView = {
  readonly name: string;
  readonly kind: string;
  readonly why: string;
  readonly command: string | null;
  readonly files: ReadonlyArray<string>;
  readonly warning?: string;
};

// What `plugins approve` prints: the plugins that got the yes, with the files that it covers, and the ones that still wait.
export type ApprovalView = {
  readonly approved: ReadonlyArray<Omit<WaitingPluginView, 'why'>>;
  readonly waiting: ReadonlyArray<WaitingPluginView>;
};

// What `plugins --draft` prints: the text for the owner, and the fingerprint that goes back with his yes.
export type DraftView = {
  readonly name: string;
  readonly kind: string;
  readonly steps: ReadonlyArray<string>;
  readonly always: boolean;
  readonly file: string;
  readonly replaces: boolean;
  readonly command: string | null;
  readonly files: ReadonlyArray<string>;
  readonly warnings: ReadonlyArray<string>;
  readonly fingerprint: string;
  // For a name of the catalogue: `unchanged`, `own-table` or `other-text`. The other two come with `plugins --catalog <name>`.
  readonly catalog?: string;
  readonly isOn?: boolean;
  readonly toFill?: boolean;
  readonly text: string;
};

// What `plugins --catalog` prints: each plugin of the catalogue, and what the workspace has of it.
export type CatalogRowView = {
  readonly name: string;
  readonly title: string;
  readonly gets: string;
  readonly reads: string;
  readonly changes: string;
  readonly hasTable: boolean;
  readonly here: string;
  readonly match?: string;
};
export const renderCatalog = (catalog: ReadonlyArray<CatalogRowView>): string => toJsonDocument({ catalog });

export const renderDraft = (draft: DraftView): string => toJsonDocument(draft);

// What `plugins approve --shown` prints: the one plugin that got the yes.
export const renderShown = (approved: ApprovalView['approved'][number]): string => toJsonDocument({ approved: [approved] });

// What `plugins --refuse` prints: the plugin that got the no.
export const renderRefusal = (refused: RefusedPluginView): string => toJsonDocument({ refused: [refused] });

export const renderApproval = (approval: ApprovalView): string => toJsonDocument(approval);

// One JSON document, so the agent that started the command reads it with no parsing rule of its own.
export const renderPlugins = (list: PluginListView): string => toJsonDocument(list);
