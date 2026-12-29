import type { Result } from './result.ts';
import { err, ok } from './result.ts';
import { researchOf, sectionOf } from './research.ts';
import { splitRun } from './run-command.ts';

export type PluginName = string & { readonly __brand: 'PluginName' };
export type PluginKind = 'script' | 'agent' | 'tool' | 'rule';

// The steps of the run that a rule plugin can change.
export const RULE_STEPS = ['triage', 'research', 'decisions', 'write', 'plan'] as const;
export type RuleStep = (typeof RULE_STEPS)[number];

type PluginBase = {
  readonly name: PluginName;
  readonly rules: string;
  // `tidy` deletes the data of the plugin (`data/<name>/`) after this number of days. With none, the data stays.
  readonly keepDays?: number;
  // `output` is the folder that a script plugin writes (from the workspace, or a full path): `changes` reads it for news.
  readonly output?: string;
  // `always: true`: the plugin is due in each run, also when nothing is new. Only a rule or agent plugin uses it.
  readonly always?: boolean;
};

// A script plugin is collected by its command line. An agent plugin has rules only: the agent obeys them.
// A tool plugin is for research only: no run collects it. Its command, when it has one, is the program
// that its Research section calls (a CLI); a tool with no command is an MCP connector.
// `timeoutMinutes` replaces the 15-minute limit of `collect` for a slow source (1 to 120 minutes).
// `everyHours` lets a slow source rest: `collect` starts it only when its last run is that old (`plugin-times.ts`).
// `sideBySide`: a word for what it shares with other plugins, such as a site or a sign-in (`plugin-lines.ts`).
export type ScriptPlugin = PluginBase & {
  readonly kind: 'script';
  readonly run: string;
  readonly timeoutMinutes?: number;
  readonly everyHours?: number;
  readonly sideBySide?: string;
};
export type AgentPlugin = PluginBase & { readonly kind: 'agent' };
export type ToolPlugin = PluginBase & { readonly kind: 'tool'; readonly command?: string };
// A rule plugin tells how to do the steps that `steps` names. It collects nothing and starts no program.
export type RulePlugin = PluginBase & { readonly kind: 'rule'; readonly steps: ReadonlyArray<RuleStep> };
export type Plugin = ScriptPlugin | AgentPlugin | ToolPlugin | RulePlugin;

// Why a plugin file is refused, in words the owner of the file can act on.
export type PluginError = { readonly message: string };

const NAME = /^[a-z][a-z0-9-]*$/;
const FENCE = '---';
const NO_FRONT_MATTER: PluginError = { message: 'the file must start with a front matter block between two --- lines' };

// The name of a `.md` file of the plugins folder without `.md` is the name of the plugin. The name becomes a folder
// name for the data of the plugin, so it is checked before it goes anywhere. Each `.md` file of the plugins folder is
// a plugin, so the reason also tells the owner what to do with a file that is not a plugin.
const pluginNameOfFile = (file: string): Result<PluginName, PluginError> => {
  const name = file.slice(0, -'.md'.length);
  return NAME.test(name)
    ? ok(name as PluginName)
    : err({
        message: `the file name must be lower-case letters, digits and hyphens, with a letter first, not "${file}": rename the file, or move a file that is not a plugin out of plugins/`,
      });
};

// Test helper: a name with no check. Production code builds the name from the file name.
export const pluginNameUnsafe = (value: string): PluginName => value as PluginName;

// `key: value   # note`: the note after the value is for the owner of the file, not for the run.
const fieldOf = (line: string): readonly [string, string] => {
  const [key] = line.split(':', 1);
  const [value] = line.slice(key.length + 1).split(' #', 1);
  return [key, value.trim()];
};

type Fields = ReadonlyMap<string, string>;
type Build = (fields: Fields, base: PluginBase) => Result<Plugin, PluginError>;

const MAX_TIMEOUT_MINUTES = 120;
const MAX_HOURS = 168;

// The whole number of a line, from 1 to `max`. No line gives undefined.
const numberOf = (fields: Fields, key: string, max: number): Result<number | undefined, PluginError> => {
  const raw = fields.get(key);
  if (raw === undefined) return ok(undefined);
  const value = Number(raw);
  const isValid = Number.isSafeInteger(value) && value >= 1 && value <= max;
  return isValid ? ok(value) : err({ message: `${key} must be a whole number from 1 to ${max}, not "${raw}"` });
};

const buildScript: Build = (fields, base) => {
  const run = fields.get('run') ?? '';
  if (run === '') return err({ message: 'a script plugin needs a run line with its command' });
  const command = splitRun(run);
  if (!command.ok) return command;
  const timeout = numberOf(fields, 'timeout_minutes', MAX_TIMEOUT_MINUTES);
  if (!timeout.ok) return timeout;
  const hours = numberOf(fields, 'every_hours', MAX_HOURS);
  if (!hours.ok) return hours;
  const word = fields.get('side_by_side');
  if (word !== undefined && !NAME.test(word)) return err({ message: `side_by_side must be a word of lower-case letters, digits and hyphens, with a letter first, not "${word}"` });
  return ok({ ...base, kind: 'script', run, timeoutMinutes: timeout.value, everyHours: hours.value, sideBySide: word, output: fields.get('output') });
};

const buildTool: Build = (fields, base) =>
  researchOf(base.rules) === undefined
    ? err({ message: 'a tool plugin needs a ## Research section with its commands' })
    : ok({ ...base, kind: 'tool', command: fields.get('command') });

// The fields of a program: a rule plugin with one of them is refused, so that a rule can never start a program.
const PROGRAM_FIELDS: ReadonlyArray<string> = ['run', 'output', 'timeout_minutes', 'every_hours', 'side_by_side', 'command'];
const isRuleStep = (step: string): step is RuleStep => (RULE_STEPS as ReadonlyArray<string>).includes(step);

const stepsOf = (raw: string): Result<ReadonlyArray<RuleStep>, PluginError> => {
  const names = raw
    .split(',')
    .map((step) => step.trim())
    .filter((step) => step !== '');
  if (names.length === 0) return err({ message: 'a rule plugin needs a steps line' });
  const unknown = names.find((step) => !isRuleStep(step));
  return unknown === undefined ? ok(names.filter((step) => isRuleStep(step))) : err({ message: `steps must name triage, research, decisions, write or plan, not "${unknown}"` });
};

const buildRule: Build = (fields, base) => {
  const program = PROGRAM_FIELDS.find((field) => fields.has(field));
  if (program !== undefined) return err({ message: `a rule plugin cannot start a program: remove ${program}` });
  const steps = stepsOf(fields.get('steps') ?? '');
  if (!steps.ok) return steps;
  return sectionOf(base.rules, '## Rules') === undefined ? err({ message: 'a rule plugin needs a ## Rules section' }) : ok({ ...base, kind: 'rule', steps: steps.value });
};

const BUILDS: Readonly<Record<PluginKind, Build>> = { script: buildScript, agent: (_fields, base) => ok({ ...base, kind: 'agent' }), tool: buildTool, rule: buildRule };

// A value that is not a whole number of 1 or more is left out: a bad line must never delete data.
const keepDaysOf = (raw: string | undefined): number | undefined => {
  const days = Number(raw);
  return Number.isSafeInteger(days) && days >= 1 ? days : undefined;
};

// An old `name` or `enabled` line is an unknown key: the file name gives the name, and the folder makes the plugin on.
const fromFields = (name: PluginName, fields: Fields, rules: string): Result<Plugin, PluginError> => {
  const kind = fields.get('kind') ?? '';
  if (!Object.hasOwn(BUILDS, kind)) return err({ message: `kind must be script, agent, tool or rule, not "${kind}"` });
  return BUILDS[kind as PluginKind](fields, { name, rules, keepDays: keepDaysOf(fields.get('keep_days')), always: fields.get('always') === 'true' });
};

// The line `- **Proof:** <text>` of the rules: what the run leaves when it applies the plugin.
const PROOF_LABEL = '**Proof:**';
const isProofLine = (line: string): boolean => line.startsWith('-') && line.slice(1).trimStart().startsWith(PROOF_LABEL);

export const proofOf = (rules: string): string | null => {
  const line = rules
    .split('\n')
    .map((one) => one.trim())
    .find((one) => isProofLine(one));
  const proof = line === undefined ? '' : line.slice(line.indexOf(PROOF_LABEL) + PROOF_LABEL.length).trim();
  return proof === '' ? null : proof;
};

export const parsePlugin = (file: string, text: string): Result<Plugin, PluginError> => {
  const name = pluginNameOfFile(file);
  if (!name.ok) return name;
  const lines = text.split(/\r?\n/);
  const end = lines.indexOf(FENCE, 1);
  if (end === -1 || lines[0] !== FENCE) return err(NO_FRONT_MATTER);
  const fields = new Map(lines.slice(1, end).map((line) => fieldOf(line)));
  const rules = lines.slice(end + 1).join('\n');
  return fromFields(name.value, fields, rules.trim());
};
