import type { CatalogMatch, CatalogPlugin } from '../domain/catalog-text.ts';
import { matchOf } from '../domain/catalog-text.ts';
import { pluginsOverLimit } from '../domain/memory-limits.ts';
import type { ApprovedFile } from '../domain/plugin-approval.ts';
import { approvalsText, commandOfPlugin, warningOf } from '../domain/plugin-approval.ts';
import type { DraftPlaces } from '../domain/plugin-draft.ts';
import { fingerprintOf, hashOfText, warningsOf } from '../domain/plugin-draft.ts';
import type { Plugin, RuleStep } from '../domain/plugin.ts';
import { parsePlugin, proofOf } from '../domain/plugin.ts';
import type { Result } from '../domain/result.ts';
import { err, ok } from '../domain/result.ts';
import type { ApprovalDeps, ApprovedPlugin } from './approve-plugins.ts';
import { programsOf, readAnswers, withYes } from './approve-plugins.ts';
import type { StepError } from './ports/step-error.ts';
import { writeFiles } from './write-files.ts';

// `plugins --draft` and `plugins approve --shown`: the owner reads a text, and his yes counts only for exactly this text. A
// draft waits in `plugins-draft/`, where no step reads it, so a plugin that is on works until the yes to its new version. The
// folder `plugins-off/` holds the plugins that the owner switched off: no command writes or deletes there.

export type DraftDeps = Omit<ApprovalDeps, 'listAll' | 'ownProgram'> & { readonly catalog?: ReadonlyArray<CatalogPlugin> };

export type DraftSummary = {
  readonly name: string;
  readonly kind: Plugin['kind'];
  readonly steps: ReadonlyArray<RuleStep>;
  readonly always: boolean;
  // Where the text is now, from the workspace.
  readonly file: string;
  // There is a plugin of this name in the plugins folder: the yes puts this text in its place.
  readonly replaces: boolean;
  readonly command: string | null;
  // The files that the yes covers.
  readonly files: ReadonlyArray<string>;
  readonly warnings: ReadonlyArray<string>;
  // It goes back in `plugins approve <name> --shown <fingerprint>`.
  readonly fingerprint: string;
  // Only for a name of the catalogue: is this its text?
  readonly catalog?: CatalogMatch;
  readonly text: string;
};
// `draftStays`: the plugin is on, but its file in `plugins-draft/` could not be deleted.
export type ShownPlugin = ApprovedPlugin & { readonly draftStays?: string };
export type PluginDraft = (name: string) => Promise<Result<DraftSummary, StepError>>;
export type ApproveShown = (name: string, fingerprint: string) => Promise<Result<ShownPlugin, StepError>>;

export const [ON, DRAFTS, OFF] = ['.marcel/plugins', '.marcel/plugins-draft', '.marcel/plugins-off'] as const;
const STEP = 'pluginDraft';
const refuse = (cause: string, message: string): Result<never, StepError> => err({ step: STEP, cause, message });

type Found = { readonly file: string; readonly text: string };
type Draft = Found & { readonly plugin: Plugin; readonly files: ReadonlyArray<ApprovedFile> };

// The text that waits in `plugins-draft/`, else the one in the plugins folder: a person can put a new file there.
const findText = async ({ files, workspace }: DraftDeps, name: string, folders: ReadonlyArray<string>): Promise<Result<Found, StepError>> => {
  for (const folder of folders) {
    const file = `${folder}/${name}.md`;
    const text = await files.readText(`${workspace}/${file}`);
    if (text.ok) return ok({ file, text: text.value });
    if (text.error.kind !== 'not-found') return refuse(text.error.kind, text.error.message);
  }
  const places = folders.map((folder) => `${folder}/`).join(' or ');
  return refuse('not-found', `no plugin "${name}" in ${places}`);
};

const readDraft = async (deps: DraftDeps, name: string, folders: ReadonlyArray<string> = [DRAFTS, ON]): Promise<Result<Draft, StepError>> => {
  const found = await findText(deps, name, folders);
  if (!found.ok) return found;
  const plugin = parsePlugin(`${name}.md`, found.value.text);
  if (!plugin.ok) return refuse('invalid', plugin.error.message);
  // The path is the one that the plugin gets with the yes.
  const files = [{ path: `${ON}/${name}.md`, hash: hashOfText(found.value.text) }, ...(await programsOf(deps, plugin.value))];
  return ok({ ...found.value, plugin: plugin.value, files });
};

// The other plugins that are in the plugins folder now: they share one limit with this text.
const othersOf = async ({ files, workspace }: DraftDeps, name: string): Promise<ReadonlyArray<{ readonly name: string; readonly text: string }>> => {
  const names = await files.listFileNames(`${workspace}/${ON}`);
  const others = (names.ok ? names.value : []).filter((one) => one !== `${name}.md`);
  const texts = await Promise.all(others.map(async (one) => ({ name: one, text: await files.readText(`${workspace}/${ON}/${one}`) })));
  return texts.flatMap(({ name: one, text }) => (text.ok ? { name: one, text: text.value } : []));
};

// What stands beside a draft: the owner must not lose a plugin that he switched off, or a change that nobody showed him.
const placesOf = async (deps: DraftDeps, name: string, file: string): Promise<DraftPlaces> => {
  const path = `${ON}/${name}.md`;
  const [off, live] = await Promise.all([deps.files.readText(`${deps.workspace}/${OFF}/${name}.md`), deps.files.readText(`${deps.workspace}/${path}`)]);
  const { approvals } = await readAnswers(deps);
  const approved = approvals.find((approval) => approval.name === name)?.files ?? [];
  const hasYes = (text: string): boolean => approved.some((one) => one.path === path && one.hash === hashOfText(text));
  return { isSwitchedOff: off.ok || off.error.kind !== 'not-found', hidesChange: file !== path && live.ok && !hasYes(live.value) };
};

// The agent wrote its own text for a name of the catalogue: the owner could think that he gets the one of the catalogue.
// Only a draft may go: a file in the plugins folder is the plugin of the owner, and it stays until his yes to the new text.
const otherTextOf = (name: string, match: CatalogMatch | undefined, file: string): ReadonlyArray<string> => {
  if (match !== 'other-text') return [];
  const wayTo = file.startsWith(DRAFTS)
    ? `Then delete this draft, and run "plugins --catalog ${name}"`
    : `Then run "plugins --catalog ${name}", and delete nothing: the one in ${ON}/ stays until his yes`;
  return [`the catalogue has another text for "${name}". Does the owner want that one? ${wayTo}. Else tell him that this text is not the one of the catalogue`];
};

export const createPluginDraft =
  (deps: DraftDeps): PluginDraft =>
  async (name) => {
    const draft = await readDraft(deps, name);
    if (!draft.ok) return draft;
    const { plugin, text, file, files } = draft.value;
    const own = `${name}.md`;
    const overLimit = pluginsOverLimit([...(await othersOf(deps, name)), { name: own, text }]).filter((over) => over.file === 'plugins' || over.file === `plugins/${own}`);
    const live = await deps.files.exists(`${deps.workspace}/${ON}/${own}`);
    const paths = files.map(({ path }) => path);
    const command = commandOfPlugin(plugin);
    const known = deps.catalog?.find((one) => one.name === name);
    const match = known && matchOf(text, known);
    const needsProof = (plugin.kind === 'rule' || plugin.kind === 'agent') && proofOf(plugin.rules) === null;
    return ok({
      name,
      kind: plugin.kind,
      steps: plugin.kind === 'rule' ? plugin.steps : [],
      always: plugin.always === true,
      file,
      replaces: file.startsWith(DRAFTS) && live.ok && live.value,
      command,
      files: paths,
      warnings: [...warningsOf({ text, needsProof, overLimit, program: warningOf(command, paths), places: await placesOf(deps, name, file) }), ...otherTextOf(name, match, file)],
      fingerprint: fingerprintOf(files),
      ...(match !== undefined && { catalog: match }),
      text,
    });
  };

// The plugin file first, then the yes: when the second write fails, the plugin waits, and the same command works again.
export const createApproveShown =
  (deps: DraftDeps): ApproveShown =>
  async (name, fingerprint) => {
    const draft = await readDraft(deps, name);
    if (!draft.ok) return draft;
    const { plugin, text, file, files } = draft.value;
    if (fingerprintOf(files) !== fingerprint)
      return refuse('changed', `the text of "${name}" is not the one that was shown: run "plugins --draft ${name}" again, show its text, and ask again. Nothing was changed`);
    const { approvals, refusals } = withYes(await readAnswers(deps), [{ name, at: deps.clock.now().toISOString(), files }]);
    const written = await writeFiles(deps.files, STEP, [
      [`${deps.workspace}/${ON}/${name}.md`, text],
      [deps.approvalsFile, approvalsText(approvals, refusals)],
    ]);
    if (!written.ok) return written;
    const removed = file.startsWith(DRAFTS) ? await deps.files.remove(`${deps.workspace}/${file}`) : ok(true);
    deps.logger.info('plugins.approve', { approved: 1 });
    const command = commandOfPlugin(plugin);
    const paths = files.map(({ path }) => path);
    const warning = warningOf(command, paths);
    return ok({ name, kind: plugin.kind, command, files: paths, ...(warning !== undefined && { warning }), ...(!removed.ok && { draftStays: file }) });
  };

export type RefuseShown = (name: string, fingerprint: string) => Promise<Result<{ readonly name: string; readonly kind: Plugin['kind'] }, StepError>>;

// `plugins --refuse <name> --shown <fingerprint>`: the owner's no to the plugin in the plugins folder, for exactly the text that he
// saw. It takes an earlier yes away. The file stays, and a later yes switches the plugin on.
export const createRefuseShown =
  (deps: DraftDeps): RefuseShown =>
  async (name, fingerprint) => {
    const live = await readDraft(deps, name, [ON]);
    if (!live.ok) return live;
    const { plugin, files } = live.value;
    if (fingerprintOf(files) !== fingerprint)
      return refuse(
        'changed',
        `the text of "${name}" in ${ON}/ is not the one that was shown. A no to a text in ${DRAFTS}/ needs no command: delete that draft. Else run "plugins --draft ${name}" again, show its text, and ask again. Nothing was changed`
      );
    const { approvals, refusals } = await readAnswers(deps);
    const isOther = (one: { readonly name: string }): boolean => one.name !== name;
    const kept = [...refusals.filter((one) => isOther(one)), { name, at: deps.clock.now().toISOString(), files }];
    const text = approvalsText(
      approvals.filter((one) => isOther(one)),
      kept
    );
    const written = await writeFiles(deps.files, STEP, [[deps.approvalsFile, text]]);
    if (!written.ok) return written;
    deps.logger.info('plugins.refuse', { refused: 1 });
    return ok({ name, kind: plugin.kind });
  };
