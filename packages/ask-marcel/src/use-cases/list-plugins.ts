import type { RefusedPlugin, WaitingPlugin } from '../domain/plugin-approval.ts';
import type { Plugin, RuleStep } from '../domain/plugin.ts';
import { parsePlugin, proofOf } from '../domain/plugin.ts';
import type { AccountedPlugin } from '../domain/plugin-receipt.ts';
import { hashOf } from '../domain/plugin-receipt.ts';
import { researchOf, sectionOf } from '../domain/research.ts';
import type { Result } from '../domain/result.ts';
import { err, ok } from '../domain/result.ts';
import type { Files } from './ports/files.ts';
import type { Logger } from './ports/logger.ts';
import type { StepError } from './ports/step-error.ts';

export type InvalidPlugin = { readonly file: string; readonly reason: string };

// A research tool for the researcher agent: its plugin and the text of its Research section.
export type ResearchTool = { readonly name: string; readonly kind: Plugin['kind']; readonly research: string };

// A plugin with the hash of its file and its Proof line: the run gives the hash back in its receipt (`done`).
export type ListedPlugin = Plugin & { readonly hash: string; readonly proof: string | null };

// Each plugin file of the plugins folder: the folder and the owner's yes make a plugin on, not a line of the file.
export type PluginList = {
  readonly plugins: ReadonlyArray<ListedPlugin>;
  readonly invalid: ReadonlyArray<InvalidPlugin>;
  readonly research: ReadonlyArray<ResearchTool>;
  // The rule plugins: the run gives each one to the steps that it names.
  readonly rules: ReadonlyArray<RuleEntry>;
  // The rule and agent plugins with no `- **Proof:**` line: a warning, as a file over its limit.
  readonly noProof: ReadonlyArray<string>;
  // The plugins that wait for the owner's yes: they are in no other list (`approve-plugins.ts`).
  readonly waiting?: ReadonlyArray<WaitingPlugin>;
  // The plugins that got a no for the text that they have now: they are off too, and nobody asks about them.
  readonly refused?: ReadonlyArray<RefusedPlugin>;
};

const isAccounted = (plugin: Plugin): boolean => plugin.kind === 'rule' || plugin.kind === 'agent';

// The rule and agent plugins: each one needs an entry in the receipt of a run.
export const accountedOf = (plugins: ReadonlyArray<ListedPlugin>): ReadonlyArray<AccountedPlugin> =>
  plugins.filter((plugin) => isAccounted(plugin)).map((plugin) => ({ name: plugin.name, hash: plugin.hash, always: plugin.always === true }));

export type RuleEntry = { readonly name: string; readonly steps: ReadonlyArray<RuleStep>; readonly rules: string; readonly map: string | null };

export type ListPluginsDeps = {
  readonly files: Files;
  readonly logger: Logger;
  readonly pluginsFolder: string;
};

export type ListPlugins = () => Promise<Result<PluginList, StepError>>;

type Loaded = { readonly file: string; readonly plugin: Result<ListedPlugin, { readonly message: string }> };

const listedOf = (file: string, text: string): Result<ListedPlugin, { readonly message: string }> => {
  const plugin = parsePlugin(file, text);
  return plugin.ok ? ok({ ...plugin.value, hash: hashOf(text), proof: proofOf(plugin.value.rules) }) : plugin;
};

const loadOne = async (deps: ListPluginsDeps, file: string): Promise<Loaded> => {
  const text = await deps.files.readText(`${deps.pluginsFolder}/${file}`);
  return { file, plugin: text.ok ? listedOf(file, text.value) : text };
};

const pluginsOf = (loaded: ReadonlyArray<Loaded>): ReadonlyArray<ListedPlugin> => loaded.flatMap(({ plugin }) => (plugin.ok ? [plugin.value] : []));

// A rule plugin gives rules, not research: it is never a research tool.
const researchToolsOf = (plugins: ReadonlyArray<Plugin>): ReadonlyArray<ResearchTool> =>
  plugins.flatMap(({ name, kind, rules }) => {
    const research = kind === 'rule' ? undefined : researchOf(rules);
    return research === undefined ? [] : { name, kind, research };
  });

// Each rule plugin, by name: the steps it changes, the text of `## Rules`, and the text of `## Map` or null.
const rulesOf = (plugins: ReadonlyArray<Plugin>): ReadonlyArray<RuleEntry> =>
  plugins
    .flatMap((plugin) =>
      plugin.kind === 'rule' ? { name: plugin.name, steps: plugin.steps, rules: sectionOf(plugin.rules, '## Rules') ?? '', map: sectionOf(plugin.rules, '## Map') ?? null } : []
    )
    .toSorted((one, other) => one.name.localeCompare(other.name));

const sortOut = (loaded: ReadonlyArray<Loaded>): PluginList => {
  const plugins = pluginsOf(loaded);
  return {
    plugins,
    invalid: loaded.flatMap(({ file, plugin }) => (plugin.ok ? [] : { file, reason: plugin.error.message })),
    research: researchToolsOf(plugins),
    rules: rulesOf(plugins),
    noProof: plugins.filter((plugin) => isAccounted(plugin) && plugin.proof === null).map((plugin) => plugin.name),
  };
};

// Each `.md` file of the plugins folder is a plugin. The other files are not read.
const isPluginFile = (name: string): boolean => name.endsWith('.md');

export const createListPlugins =
  (deps: ListPluginsDeps): ListPlugins =>
  async () => {
    const names = await deps.files.listFileNames(deps.pluginsFolder);
    // A workspace with no plugins folder has no plugins: the run then reads the store only.
    if (!names.ok && names.error.kind !== 'not-found') return err({ step: 'listPlugins', cause: names.error.kind, message: names.error.message });
    const list = sortOut(await Promise.all((names.ok ? names.value : []).filter((name) => isPluginFile(name)).map((file) => loadOne(deps, file))));
    deps.logger.info('plugins.listed', { plugins: list.plugins.length, invalid: list.invalid.length });
    return ok(list);
  };
