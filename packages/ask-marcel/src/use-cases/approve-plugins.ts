import type { ApprovedFile, Approval, RefusedPlugin, WaitingPlugin } from '../domain/plugin-approval.ts';
import { approvalsText, candidatesOf, commandOfPlugin, parseApprovals, parseRefusals, refusalOf, waitingOf, warningOf } from '../domain/plugin-approval.ts';
import { fromWorkspace } from '../domain/plugin-outputs.ts';
import type { Plugin } from '../domain/plugin.ts';
import type { Result } from '../domain/result.ts';
import { err, ok } from '../domain/result.ts';
import type { ListPlugins, PluginList } from './list-plugins.ts';
import type { Clock } from './ports/clock.ts';
import type { FileHashes } from './ports/file-hashes.ts';
import type { Files } from './ports/files.ts';
import type { Logger } from './ports/logger.ts';
import type { StepError } from './ports/step-error.ts';
import { writeFiles } from './write-files.ts';

export type ApprovalDeps = {
  readonly files: Files;
  readonly hashes: FileHashes;
  readonly clock: Clock;
  readonly logger: Logger;
  readonly workspace: string;
  // `.marcel/plugins-approved.json`: `plugins approve` and `plugins --refuse` write it, and a restore takes a yes away.
  readonly approvalsFile: string;
  // Each plugin file of the folder, approved or not.
  readonly listAll: ListPlugins;
  // The program that runs now, when it is the one of the package. In the package for Bun: each file that starts it.
  readonly ownProgram?: string | ReadonlyArray<string>;
};

export type ApprovedPlugin = {
  readonly name: string;
  readonly kind: Plugin['kind'];
  readonly command: string | null;
  readonly files: ReadonlyArray<string>;
  readonly warning?: string;
};
export type ApprovalSummary = { readonly approved: ReadonlyArray<ApprovedPlugin>; readonly waiting: ReadonlyArray<WaitingPlugin> };
export type ApprovePlugins = (names: ReadonlyArray<string>) => Promise<Result<ApprovalSummary, StepError>>;

const refuse = (cause: string, message: string): Result<never, StepError> => err({ step: 'approvePlugins', cause, message });

type Hashing = Pick<ApprovalDeps, 'hashes' | 'workspace'>;

// A path that is not a file has no hash: it is left out.
const hashesOf = async (deps: Hashing, paths: ReadonlyArray<string>): Promise<ReadonlyArray<ApprovedFile>> => {
  const hashed = await Promise.all(paths.map(async (path) => ({ path, hash: await deps.hashes.hashOf(fromWorkspace(path, deps.workspace)) })));
  return hashed.flatMap(({ path, hash }) => (hash.ok ? { path, hash: hash.value } : []));
};

// The files that the command of a plugin names.
export const programsOf = async (deps: Hashing, plugin: Plugin): Promise<ReadonlyArray<ApprovedFile>> => {
  const command = commandOfPlugin(plugin);
  return command === null ? [] : hashesOf(deps, candidatesOf(command));
};

// The plugin file first, then the files that its command names.
const filesOf = async (deps: ApprovalDeps, plugin: Plugin): Promise<ReadonlyArray<ApprovedFile>> => [
  ...(await hashesOf(deps, [`.marcel/plugins/${plugin.name}.md`])),
  ...(await programsOf(deps, plugin)),
];

// Each yes and each no of the owner.
export type OwnerAnswers = { readonly approvals: ReadonlyArray<Approval>; readonly refusals: ReadonlyArray<Approval> };
export const readAnswers = async (deps: Pick<ApprovalDeps, 'files' | 'approvalsFile'>): Promise<OwnerAnswers> => {
  const text = await deps.files.readText(deps.approvalsFile);
  const all = text.ok ? text.value : '';
  return { approvals: parseApprovals(all), refusals: parseRefusals(all) };
};

// The answers with a new yes: it takes the place of an earlier yes or no to the same plugin.
export const withYes = ({ approvals, refusals }: OwnerAnswers, given: ReadonlyArray<Approval>): OwnerAnswers => {
  const isOther = ({ name }: Approval): boolean => given.every((one) => one.name !== name);
  return { approvals: [...approvals.filter((one) => isOther(one)), ...given], refusals: refusals.filter((one) => isOther(one)) };
};

type OffPlugins = { readonly waiting: ReadonlyArray<WaitingPlugin>; readonly refused: ReadonlyArray<RefusedPlugin> };

const offIn = async (deps: ApprovalDeps, list: PluginList, { approvals, refusals }: OwnerAnswers): Promise<OffPlugins> => {
  const found = await Promise.all(list.plugins.map(async (plugin) => ({ plugin, files: await filesOf(deps, plugin) })));
  const offWith = (own?: ReadonlyArray<string>): OffPlugins => {
    const states = found.map(({ plugin, files }) => ({ plugin, no: refusalOf(plugin.name, files, refusals, own), waiting: waitingOf(plugin, files, approvals, own) }));
    return {
      waiting: states.flatMap(({ no, waiting }) => (no === undefined ? (waiting ?? []) : [])),
      refused: states.flatMap(({ plugin, no }) => (no === undefined ? [] : { name: plugin.name, kind: plugin.kind, at: no.at })),
    };
  };
  const off = offWith();
  const answered = new Set<string>([...approvals, ...refusals].map(({ name }) => name));
  // The program is large: it is read only when a plugin changed since the owner's answer.
  if (deps.ownProgram === undefined || off.waiting.every(({ name }) => !answered.has(name))) return off;
  const own = await Promise.all([deps.ownProgram].flat().map(async (file) => deps.hashes.hashOf(file)));
  return offWith(own.filter((hash) => hash.ok).map((hash) => hash.value));
};

// The plugins that the owner said yes to. A plugin that waits, or that got a no, is in no list that a step
// reads or starts.
export const createApprovedPlugins =
  (deps: ApprovalDeps): ListPlugins =>
  async () => {
    const all = await deps.listAll();
    if (!all.ok) return all;
    const { waiting, refused } = await offIn(deps, all.value, await readAnswers(deps));
    const held = new Set<string>([...waiting, ...refused].map((plugin) => plugin.name));
    const isOn = ({ name }: { readonly name: string }): boolean => !held.has(name);
    const { plugins, invalid, research, rules, noProof } = all.value;
    deps.logger.info('plugins.approved', { on: plugins.length - held.size, waiting: waiting.length });
    return ok({
      plugins: plugins.filter((plugin) => isOn(plugin)),
      invalid,
      research: research.filter((tool) => isOn(tool)),
      rules: rules.filter((rule) => isOn(rule)),
      noProof: noProof.filter((name) => isOn({ name })),
      waiting,
      ...(refused.length > 0 && { refused }),
    });
  };

// `plugins approve <name> ...`: writes the owner's yes. One name that is not a valid plugin refuses the whole command.
export const createApprovePlugins =
  (deps: ApprovalDeps): ApprovePlugins =>
  async (names) => {
    const all = await deps.listAll();
    if (!all.ok) return all;
    const chosen = all.value.plugins.filter((plugin) => names.includes(plugin.name));
    const unknown = names.filter((name) => chosen.every((plugin) => plugin.name !== name));
    if (unknown.length > 0) return refuse('unknown-plugin', `no valid plugin in the plugins folder: ${unknown.join(', ')}`);
    const at = deps.clock.now().toISOString();
    const given = await Promise.all(chosen.map(async (plugin) => ({ plugin, approval: { name: plugin.name, at, files: await filesOf(deps, plugin) } })));
    const answers = withYes(
      await readAnswers(deps),
      given.map(({ approval }) => approval)
    );
    const written = await writeFiles(deps.files, 'approvePlugins', [[deps.approvalsFile, approvalsText(answers.approvals, answers.refusals)]]);
    if (!written.ok) return written;
    deps.logger.info('plugins.approve', { approved: given.length });
    const approved = given.map(({ plugin, approval }) => {
      const [command, paths] = [commandOfPlugin(plugin), approval.files.map((file) => file.path)];
      const warning = warningOf(command, paths);
      return { name: plugin.name, kind: plugin.kind, command, files: paths, ...(warning !== undefined && { warning }) };
    });
    const { waiting } = await offIn(deps, all.value, answers);
    return ok({ approved, waiting });
  };
