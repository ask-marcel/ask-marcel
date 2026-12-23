import type { Result } from './result.ts';
import { err, ok } from './result.ts';
import { jsonFieldsOf } from './utilities/json-fields.ts';

// `<run>/writes/<group>/ops.json`: the tasks and the calendar drafts that a drafter proposes. An agent writes the file,
// so each command and each option must be in a list of this file. What is not in the list is refused: a delete, a
// remove, a notice to other persons, a series, and each option that a later version of the write tool adds.

type Fields = Readonly<Record<string, unknown>>;

// `op`: the op of `apply-todo-ops`, or null for a command with options.
export type AskedWrite = {
  readonly kind: 'task' | 'calendar';
  readonly command: string;
  readonly options: Readonly<Record<string, string>>;
  readonly op: Fields | null;
  readonly title: string;
  readonly why: string;
};

type Parsed<T> = Result<T, { readonly message: string }>;

const TODO_OPS: ReadonlySet<unknown> = new Set(['add', 'update', 'move']);

const TASK_OPTIONS = ['title', 'due', 'start', 'status', 'percent', 'priority', 'labels', 'bucket', 'assign'];
const DRAFT_OPTIONS = ['subject', 'start', 'end', 'all-day', 'location', 'body', 'body-file', 'planned-attendees', 'show-as', 'categories', 'reminder'];

type Commands = ReadonlyMap<unknown, ReadonlyArray<string>>;

const PLANNER_COMMANDS: Commands = new Map([
  ['create-planner-task', ['plan', ...TASK_OPTIONS]],
  ['update-planner-task', ['task-id', ...TASK_OPTIONS]],
  ['update-planner-task-details', ['task-id', 'description', 'notes-html', 'checklist-file', 'preview']],
]);
const CALENDAR_COMMANDS: Commands = new Map([
  ['create-calendar-draft', [...DRAFT_OPTIONS, 'teams']],
  ['update-calendar-draft', ['event-id', ...DRAFT_OPTIONS]],
]);

const refuse = (message: string): Result<never, { readonly message: string }> => err({ message });

const isObject = (value: unknown): value is Fields => typeof value === 'object' && value !== null && !Array.isArray(value);
const objectOf = (value: unknown): Fields => (isObject(value) ? value : {});
const textOf = (value: unknown): string => (typeof value === 'string' ? value : '');

const unknownFieldOf = (fields: Fields, known: ReadonlyArray<string>): string | undefined => Object.keys(fields).find((name) => !known.includes(name));

// What is wrong with an entry of any list: each line of the batch shows its reason to the owner.
const entryProblem = (entry: Fields, known: ReadonlyArray<string>): string | undefined => {
  if (textOf(entry['why']).trim() === '') return 'needs a why';
  const unknown = unknownFieldOf(entry, known);
  return unknown === undefined ? undefined : `unknown field ${unknown}`;
};

const toDoWrite = (entry: Fields): Parsed<AskedWrite> => {
  const problem = entryProblem(entry, ['why', 'op']);
  if (problem !== undefined) return refuse(problem);
  const op = objectOf(entry['op']);
  if (!TODO_OPS.has(op['op'])) return refuse(`the op ${String(op['op'])} is not for a batch`);
  const title = textOf(op['title'] ?? objectOf(op['set'])['title']);
  return ok({ kind: 'task', command: 'apply-todo-ops', options: {}, op, title, why: textOf(entry['why']) });
};

const optionProblem = (options: Fields, permitted: ReadonlyArray<string>): string | undefined => {
  if (Object.keys(options).length === 0) return 'needs options';
  const unknown = unknownFieldOf(options, permitted);
  if (unknown !== undefined) return `the option ${unknown} is not for a batch`;
  const noText = Object.keys(options).find((name) => typeof options[name] !== 'string');
  return noText === undefined ? undefined : `the option ${noText} must be a text`;
};

const commandWrite = (entry: Fields, kind: AskedWrite['kind'], commands: Commands): Parsed<AskedWrite> => {
  const problem = entryProblem(entry, ['why', 'command', 'options']);
  if (problem !== undefined) return refuse(problem);
  const permitted = commands.get(entry['command']);
  if (permitted === undefined) return refuse(`the command ${String(entry['command'])} is not for a batch`);
  const options = objectOf(entry['options']);
  const wrong = optionProblem(options, permitted);
  if (wrong !== undefined) return refuse(wrong);
  const title = textOf(options['title'] ?? options['subject']);
  return ok({ kind, command: textOf(entry['command']), options: options as Readonly<Record<string, string>>, op: null, title, why: textOf(entry['why']) });
};

// A line of a batch file passes the same checks as an entry of ops.json: an agent can edit the file. Its kind and its op
// give the command; a To Do line has no options.
export const checkedWrite = (kind: AskedWrite['kind'], { why, op, command, options }: Fields): Parsed<AskedWrite> => {
  if (kind === 'calendar') return commandWrite({ why, command, options }, kind, CALENDAR_COMMANDS);
  return op === null ? commandWrite({ why, command, options }, kind, PLANNER_COMMANDS) : toDoWrite({ why, op });
};

const READERS: Readonly<Record<string, (entry: Fields) => Parsed<AskedWrite>>> = {
  todo: toDoWrite,
  planner: (entry) => commandWrite(entry, 'task', PLANNER_COMMANDS),
  calendar: (entry) => commandWrite(entry, 'calendar', CALENDAR_COMMANDS),
};

const listOf = (name: string, value: unknown, read: (entry: Fields) => Parsed<AskedWrite>): Parsed<ReadonlyArray<AskedWrite>> => {
  if (!Array.isArray(value)) return refuse(`${name} must be a list`);
  const writes: AskedWrite[] = [];
  for (const [at, entry] of value.entries()) {
    const write = read(objectOf(entry));
    if (!write.ok) return refuse(`${name} ${at + 1}: ${write.error.message}`);
    writes.push(write.value);
  }
  return ok(writes);
};

// One wrong entry refuses the whole file: the drafter corrects it, and no part of it gets lost with no word.
export const parseWriteOps = (text: string): Parsed<ReadonlyArray<AskedWrite>> => {
  if (!text.trimStart().startsWith('{')) return refuse('not a JSON object');
  const fields = jsonFieldsOf(text);
  if (Object.keys(fields).length === 0 && text.replaceAll(/\s/g, '') !== '{}') return refuse('not a JSON object');
  const unknown = unknownFieldOf(fields, Object.keys(READERS));
  if (unknown !== undefined) return refuse(`unknown field ${unknown}`);
  const writes: AskedWrite[] = [];
  for (const [name, read] of Object.entries(READERS)) {
    const list = listOf(name, fields[name] ?? [], read);
    if (!list.ok) return list;
    writes.push(...list.value);
  }
  return ok(writes);
};
