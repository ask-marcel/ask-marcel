import { fromWorkspace } from './plugin-outputs.ts';
import type { Plugin } from './plugin.ts';
import { splitRun } from './run-command.ts';
import { jsonFieldsOf } from './utilities/json-fields.ts';

// The owner's yes for a plugin: its file, and each file that its command line names, with the hash of that moment. A
// plugin file can steer the agent and start a program with the rights of the owner, so a new file, or a change of one
// of these files, waits for a new yes.
// `path`: from the workspace, or a full path.
export type ApprovedFile = { readonly path: string; readonly hash: string };
export type Approval = { readonly name: string; readonly at: string; readonly files: ReadonlyArray<ApprovedFile> };
// A plugin with the owner's no. The no has the form of a yes (`Approval`), and it holds for exactly these files: nobody asks
// again until one of them changes.
export type RefusedPlugin = { readonly name: string; readonly kind: Plugin['kind']; readonly at: string };

// `command`: the command line that `collect` starts, or the program of a research tool.
export type WaitingPlugin = {
  readonly name: string;
  readonly kind: Plugin['kind'];
  readonly why: 'new' | 'changed';
  readonly command: string | null;
  // The files that are new, changed or gone since the yes. For a new plugin, each file that the yes will cover.
  readonly files: ReadonlyArray<string>;
  // The command names no program file that the yes can cover.
  readonly warning?: string;
};

export const commandOfPlugin = (plugin: Plugin): string | null => {
  if (plugin.kind === 'script') return plugin.run;
  return plugin.kind === 'tool' ? (plugin.command ?? null) : null;
};

const wordsOf = (command: string): ReadonlyArray<string> => {
  const split = splitRun(command);
  return (split.ok ? split.value : []).flatMap((word) => (word.startsWith('-') && word.includes('=') ? word.slice(word.indexOf('=') + 1) : word)).filter((word) => word !== '');
};

// `bun tools/sync` starts tools/sync.ts, and Windows starts tools/ledger.exe for `tools/ledger`.
const EXTENSIONS = ['.ts', '.js', '.mjs', '.cjs', '.py', '.sh', '.ps1', '.exe', '.cmd', '.bat'] as const;
const EXTENSION = /\.(\w+)$/;
const lastPartOf = (path: string): string => path.slice(path.lastIndexOf('/') + 1);
const isProgram = (path: string): boolean => {
  const name = lastPartOf(path).toLowerCase();
  const extension = EXTENSION.exec(name)?.[0];
  return extension === undefined || name === 'package.json' || (EXTENSIONS as ReadonlyArray<string>).includes(extension);
};
const withExtensions = (path: string): ReadonlyArray<string> => (EXTENSION.test(lastPartOf(path)) ? [path] : [path, ...EXTENSIONS.map((extension) => path + extension)]);

// `python3 -m tools.sync` starts tools/sync.py, or tools/sync/__main__.py.
const moduleFilesOf = (words: ReadonlyArray<string>): ReadonlyArray<string> => {
  const module = words.at(words.indexOf('-m') + 1)?.replaceAll('.', '/');
  return module === undefined || !words.includes('-m') ? [] : [`${module}.py`, `${module}/__main__.py`];
};

// Each path that a word of the command can name, from the workspace (where the command starts) or a full path: the word
// itself, the word in a folder that another word names (`bun --cwd C:/collectors sync.ts`), and the words of a quoted
// command (`sh -c "sh x.sh"`). Most of them are not there: the caller looks. A path never holds the workspace folder, so
// that a yes holds when the folder has a new place. A program that is found in another way gives a warning.
export const candidatesOf = (command: string): ReadonlyArray<string> => {
  const outer = wordsOf(command);
  const words = [...new Set([...outer, ...outer.flatMap((word) => wordsOf(word))])];
  const named = [...words, ...moduleFilesOf(words), 'package.json'];
  return [...new Set([...named, ...words.flatMap((base) => named.map((word) => fromWorkspace(word, base)))].flatMap((path) => withExtensions(path)))];
};

const NO_PROGRAM = 'no program file of this command was found: a later change of the program asks for no new yes';

// `files`: the files that the yes covers, the plugin file with them.
export const warningOf = (command: string | null, files: ReadonlyArray<string>): string | undefined =>
  command === null || files.some((file) => isProgram(file)) ? undefined : NO_PROGRAM;

const START_END = '.js';

// The files that are new, changed or gone since the yes. `own`: the hash of the program that runs now, or in the
// package for Bun of each file that starts it. The owner installed it, and it is the one that looks here: a new yes for it
// protects from nothing. So a program that the yes covers, and that is now this program, did not change: else each update of
// Ask Marcel turns off each plugin that starts it.
const changedSince = (approval: Approval, files: ReadonlyArray<ApprovedFile>, own: string | ReadonlyArray<string> | undefined): ReadonlyArray<string> => {
  const [then, now] = [approval.files, files].map((list) => new Map(list.map(({ path, hash }) => [path, hash])));
  const owns = new Set<string | undefined>([own].flat());
  const isOwn = (path: string): boolean => then.has(path) && now.has(path) && owns.has(now.get(path));
  // The package for Bun has `ask-marcel.js` beside `ask-marcel`, and the normal one has not. So after a change between the two,
  // this file is new or gone. It counts as no change only when the file that the yes covers, `ask-marcel`, is this program
  // now, and a new `ask-marcel.js` is a file of this program too: by the hash, never by the name.
  const isPart = (path: string): boolean => path.endsWith(START_END) && isOwn(path.slice(0, -START_END.length)) && (!now.has(path) || owns.has(now.get(path)));
  return [...new Set([...now.keys(), ...then.keys()])].filter((path) => now.get(path) !== then.get(path) && !isOwn(path) && !isPart(path));
};

// Why a plugin waits for the owner's yes, or undefined when the yes still holds for each file.
export const waitingOf = (
  plugin: Plugin,
  files: ReadonlyArray<ApprovedFile>,
  approvals: ReadonlyArray<Approval>,
  own?: string | ReadonlyArray<string>
): WaitingPlugin | undefined => {
  const approval = approvals.find((one) => one.name === plugin.name);
  const command = commandOfPlugin(plugin);
  const paths = files.map((file) => file.path);
  const warning = warningOf(command, paths);
  const base = { name: plugin.name, kind: plugin.kind, command, ...(warning !== undefined && { warning }) };
  if (approval === undefined) return { ...base, why: 'new', files: paths };
  const changed = changedSince(approval, files, own);
  return changed.length === 0 ? undefined : { ...base, why: 'changed', files: changed };
};

// The no that still holds for these files, or undefined. It goes before a yes.
export const refusalOf = (name: string, files: ReadonlyArray<ApprovedFile>, refusals: ReadonlyArray<Approval>, own?: string | ReadonlyArray<string>): Approval | undefined =>
  refusals.find((one) => one.name === name && changedSince(one, files, own).length === 0);

const isFile = (value: unknown): value is ApprovedFile => {
  const { path, hash } = new Object(value) as Readonly<Record<string, unknown>>;
  return typeof path === 'string' && typeof hash === 'string';
};
const isApproval = (value: unknown): value is Approval => {
  const { name, at, files } = new Object(value) as Readonly<Record<string, unknown>>;
  return typeof name === 'string' && typeof at === 'string' && Array.isArray(files) && files.length > 0 && files.every((file) => isFile(file));
};

const listIn = (value: unknown): ReadonlyArray<Approval> => (Array.isArray(value) ? value.filter((one) => isApproval(one)) : []);
// An approval that cannot be read is no approval: the plugin waits. The same for a no: the owner gets the question again.
export const parseApprovals = (text: string): ReadonlyArray<Approval> => listIn(jsonFieldsOf(text)['plugins']);
export const parseRefusals = (text: string): ReadonlyArray<Approval> => listIn(jsonFieldsOf(text)['refused']);

const byName = (list: ReadonlyArray<Approval>): ReadonlyArray<Approval> => list.toSorted((one, other) => one.name.localeCompare(other.name));
// A no stands in a list of its own: an older version of the program does not read it, finds no yes, and starts nothing.
export const approvalsText = (approvals: ReadonlyArray<Approval>, refusals: ReadonlyArray<Approval> = []): string =>
  `${JSON.stringify({ version: 1, plugins: byName(approvals), ...(refusals.length > 0 && { refused: byName(refusals) }) }, undefined, 2)}\n`;
