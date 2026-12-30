import type { CatalogMatch, CatalogPlugin } from '../domain/catalog-text.ts';
import { hasOpenRow, matchOf, withOwnRows } from '../domain/catalog-text.ts';
import type { Approval } from '../domain/plugin-approval.ts';
import { hashOfText } from '../domain/plugin-draft.ts';
import type { Result } from '../domain/result.ts';
import { err, ok } from '../domain/result.ts';
import { readAnswers } from './approve-plugins.ts';
import type { DraftDeps, DraftSummary } from './plugin-draft.ts';
import { createPluginDraft, DRAFTS, OFF, ON } from './plugin-draft.ts';
import type { StepError } from './ports/step-error.ts';

// `plugins --catalog`: the list of the plugins that everybody can add, and `plugins --catalog <name>`, which lays one text in
// `plugins-draft/`, as if the agent had written it. Nothing is on before the yes: that is `plugins approve --shown`.

export type CatalogDeps = DraftDeps & { readonly catalog: ReadonlyArray<CatalogPlugin> };

// `waits`: in the plugins folder, with no yes. `refused`: there too, and the owner said no to this text.
export type CatalogPlace = 'on' | 'waits' | 'refused' | 'draft' | 'switched-off' | 'no';
export type CatalogRow = Omit<CatalogPlugin, 'text'> & { readonly here: CatalogPlace; readonly match?: CatalogMatch };
// `isOn`: exactly this text is on already. `toFill`: the table has an open row.
export type CatalogDraft = DraftSummary & { readonly isOn: boolean; readonly toFill: boolean };
export type ListCatalog = () => Promise<ReadonlyArray<CatalogRow>>;
export type LayFromCatalog = (name: string) => Promise<Result<CatalogDraft, StepError>>;

const refuse = (cause: string, message: string): Result<never, StepError> => err({ step: 'pluginCatalog', cause, message });

const isApproved = (approvals: ReadonlyArray<Approval>, name: string, text: string): boolean =>
  approvals.some((one) => one.name === name && one.files.some(({ path, hash }) => path === `${ON}/${name}.md` && hash === hashOfText(text)));

// The text of this name in a folder of the workspace. Undefined: there is none.
const textIn = async ({ files, workspace }: CatalogDeps, folder: string, name: string): Promise<Result<string | undefined, StepError>> => {
  const text = await files.readText(`${workspace}/${folder}/${name}.md`);
  if (text.ok) return text;
  return text.error.kind === 'not-found' ? ok(undefined) : refuse(text.error.kind, text.error.message);
};

export const createListCatalog =
  (deps: CatalogDeps): ListCatalog =>
  async () => {
    const { approvals, refusals } = await readAnswers(deps);
    const stateOf = (name: string, text: string): 'refused' | 'on' | 'waits' => {
      if (isApproved(refusals, name, text)) return 'refused';
      return isApproved(approvals, name, text) ? 'on' : 'waits';
    };
    const rowOf = async ({ text, ...card }: CatalogPlugin): Promise<CatalogRow> => {
      const places = [
        [ON, 'waits'],
        [DRAFTS, 'draft'],
        [OFF, 'switched-off'],
      ] as const;
      for (const [folder, here] of places) {
        const own = await textIn(deps, folder, card.name);
        if (!own.ok) return { ...card, here };
        if (own.value === undefined) continue;
        return { ...card, here: folder === ON ? stateOf(card.name, own.value) : here, match: matchOf(own.value, { ...card, text }) };
      }
      return { ...card, here: 'no' };
    };
    return Promise.all(deps.catalog.map(async (plugin) => rowOf(plugin)));
  };

// The text that goes into `plugins-draft/`. Undefined: the text that is there stays, and the answer is about that one.
type OwnTexts = { readonly draft: string | undefined; readonly live: string | undefined };
// With an open row he still has to fill it in: that needs a copy in `plugins-draft/`, since the one that is on never changes.
const isComplete = (text: string, plugin: CatalogPlugin): boolean => matchOf(text, plugin) !== 'other-text' && !hasOpenRow(text);
const textToLay = (plugin: CatalogPlugin, { draft, live }: OwnTexts): Result<string | undefined, StepError> => {
  const { name } = plugin;
  if (draft !== undefined && matchOf(draft, plugin) === 'other-text')
    return refuse('draft-waits', `another text of "${name}" waits in ${DRAFTS}/: ask the owner if he still wants that one. Nothing was changed`);
  if (draft === undefined && live !== undefined && isComplete(live, plugin)) return ok(undefined);
  if (draft !== undefined && matchOf(draft, plugin) === 'own-table') return ok(undefined);
  const text = withOwnRows(plugin, live ?? '');
  return text === undefined ? refuse('own-table', `"${name}" in ${ON}/ has a table that does not fit the one of the catalogue: it stays. Nothing was changed`) : ok(text);
};

// Why the workspace cannot take this plugin now, else what is there of it.
const findOwn = async (deps: CatalogDeps, name: string): Promise<Result<OwnTexts, StepError>> => {
  const memory = await deps.files.exists(`${deps.workspace}/.marcel/memory`);
  if (!memory.ok || !memory.value) return refuse('no-workspace', 'there is no work folder of Ask Marcel here: a plugin works in the daily plan');
  const off = await textIn(deps, OFF, name);
  if (!off.ok || off.value !== undefined)
    return refuse('switched-off', `a plugin "${name}" is switched off, in ${OFF}/: ask the owner if he wants that one again. Nothing was changed`);
  const [draft, live] = [await textIn(deps, DRAFTS, name), await textIn(deps, ON, name)];
  if (!draft.ok) return draft;
  return live.ok ? ok({ draft: draft.value, live: live.value }) : live;
};

const writeDraft = async ({ files, workspace }: CatalogDeps, name: string, text: string | undefined): Promise<Result<true, StepError>> => {
  if (text === undefined) return ok(true);
  const written = await files.writeText(`${workspace}/${DRAFTS}/${name}.md`, text);
  return written.ok ? written : refuse(written.error.kind, written.error.message);
};

export const createLayFromCatalog =
  (deps: CatalogDeps): LayFromCatalog =>
  async (name) => {
    const plugin = deps.catalog.find((one) => one.name === name);
    if (plugin === undefined) return refuse('not-in-catalog', `the catalogue has no plugin "${name}". It has: ${deps.catalog.map((one) => one.name).join(', ')}`);
    const own = await findOwn(deps, name);
    if (!own.ok) return own;
    const text = textToLay(plugin, own.value);
    if (!text.ok) return text;
    const written = await writeDraft(deps, name, text.value);
    if (!written.ok) return written;
    const summary = await createPluginDraft(deps)(name);
    if (!summary.ok) return summary;
    const { approvals } = await readAnswers(deps);
    const isOn = summary.value.text === own.value.live && isApproved(approvals, name, summary.value.text);
    return ok({ ...summary.value, isOn, toFill: hasOpenRow(summary.value.text) });
  };
