import type { MovedMessage, PlannedMove } from './move-list.ts';
import { jsonFieldsOf } from './utilities/json-fields.ts';
import type { AskedWrite } from './write-ops.ts';

// The write batch of a run: each task, calendar draft and mail move as one line, with the answer of its dry run. The
// owner says yes to the batch, so a line holds all that its write needs.

export type AskedLine = Omit<AskedWrite, 'kind'> & {
  // The number that the owner uses to take a line out.
  readonly n: number;
  readonly kind: AskedWrite['kind'] | 'move';
  // A move only: the note of its thread, its source folder, and its messages. Else null, null and an empty list.
  readonly thread: string | null;
  readonly from: string | null;
  // A move only: the time of the newest message of the thread in the store. A newer mail keeps the thread in its folder.
  readonly last: string | null;
  readonly messages: ReadonlyArray<MovedMessage>;
};

// `before`: the state of each item at the dry run, null for a new item. `reason`: why a line is refused.
export type BatchLine = AskedLine & { readonly state: 'planned' | 'refused'; readonly before: ReadonlyArray<unknown>; readonly reason: string | null };

export type DryRun =
  | { readonly kind: 'planned'; readonly before: ReadonlyArray<unknown> }
  | { readonly kind: 'refused'; readonly reason: string }
  // No line can pass: no sign-in, or no answer that the code can read.
  | { readonly kind: 'stopped'; readonly message: string };

type Unnumbered = Omit<AskedLine, 'n'>;

const lineOfWrite = (write: AskedWrite): Unnumbered => ({ ...write, thread: null, from: null, last: null, messages: [] });

const lineOfMove = ({ thread, from, to, last, messages, subject, summary }: PlannedMove): Unnumbered => ({
  kind: 'move',
  command: 'move-mail-message',
  options: { to },
  op: null,
  thread,
  from,
  last,
  messages,
  title: subject,
  why: summary,
});

// The tasks first, then the calendar drafts, then the moves: a move is the last thing that a run does.
export const askedLinesOf = (writes: ReadonlyArray<AskedWrite>, moves: ReadonlyArray<PlannedMove>): ReadonlyArray<AskedLine> => {
  const ofKind = (kind: AskedWrite['kind']): ReadonlyArray<Unnumbered> => writes.filter((write) => write.kind === kind).map((write) => lineOfWrite(write));
  return [...ofKind('task'), ...ofKind('calendar'), ...moves.map((move) => lineOfMove(move))].map((line, at) => ({ ...line, n: at + 1 }));
};

type InputFile = { readonly path: string; readonly text: string };

// The file that a line gives to its command: the op of a task, or the message ids of a move. A file has no length limit
// of a command line.
export const inputOf = (line: AskedLine, folder: string): InputFile | undefined => {
  if (line.op !== null) return { path: `${folder}/line-${line.n}.json`, text: JSON.stringify({ ops: [line.op] }) };
  return line.kind === 'move' ? { path: `${folder}/line-${line.n}.txt`, text: line.messages.map((message) => `${message.id}\n`).join('') } : undefined;
};

// The command of a line with its arguments. Each value is in the same argument as its option (`--subject=...`), so a
// text of a mail can never become an option.
export const argumentsOf = (line: AskedLine, folder: string): ReadonlyArray<string> => {
  const input = inputOf(line, folder);
  const file = input === undefined ? [] : [`--${line.kind === 'move' ? 'ids-file' : 'file'}=${input.path}`];
  return [line.command, ...file, ...Object.entries(line.options).map(([name, value]) => `--${name}=${value}`)];
};

// A move into one of these folders is a delete, a junk report or a send. The write tool refuses them too, in each language.
const NEVER_TARGETS: ReadonlySet<string> = new Set(['deleteditems', 'recoverableitems', 'junkemail', 'outbox']);

export const refusedTarget = (line: AskedLine): string | undefined => {
  const to = line.kind === 'move' ? (line.options['to'] ?? '') : '';
  const names = to.split('/').map((name) => name.replaceAll(/\s/g, '').toLowerCase());
  return names.some((name) => NEVER_TARGETS.has(name)) ? `a batch never moves mail to ${to}` : undefined;
};

// The sign-in codes of the write tool: each later line would fail in the same way.
export const SIGN_IN_CODES: ReadonlySet<unknown> = new Set([
  'not_authenticated',
  'secondary_token_unavailable',
  'auth_cancelled',
  'sign_in_in_progress',
  'token_cache_unwritable',
  'token_helper_unavailable',
]);

const NO_DRY_RUN: DryRun = { kind: 'stopped', message: 'ask-marcel-office-write gave no dry run' };

const fieldsOf = (value: unknown): Readonly<Record<string, unknown>> => new Object(value) as Readonly<Record<string, unknown>>;

const readError = (answer: Readonly<Record<string, unknown>>): DryRun => {
  if (typeof answer['error'] !== 'string') return NO_DRY_RUN;
  return SIGN_IN_CODES.has(answer['errorCode']) ? { kind: 'stopped', message: answer['error'] } : { kind: 'refused', reason: answer['error'] };
};

// The JSON answer of one `--dry-run`. One item that the command passes over refuses the whole line: the store and the
// mailbox do not agree on it, so the owner would say yes to something else.
export const readDryRun = (text: string): DryRun => {
  const answer = jsonFieldsOf(text);
  if (answer['ok'] !== true) return readError(answer);
  const { dryRun, changes, skipped } = fieldsOf(answer['data']);
  if (dryRun !== true || !Array.isArray(changes)) return NO_DRY_RUN;
  if (Array.isArray(skipped) && skipped.length > 0) return { kind: 'refused', reason: String(fieldsOf(skipped[0])['reason'] ?? 'the dry run passes over an item') };
  if (changes.length === 0) return { kind: 'refused', reason: 'the dry run shows no change' };
  return { kind: 'planned', before: changes.map((change) => fieldsOf(change)['before'] ?? null) };
};

// An op with only a task id has no title: the dry run knows it.
const titleOf = (line: AskedLine, before: ReadonlyArray<unknown>): string => {
  if (line.title !== '') return line.title;
  const item = fieldsOf(before[0]);
  return String(item['title'] ?? item['subject'] ?? line.command);
};

export const lineOf = (line: AskedLine, answer: Exclude<DryRun, { readonly kind: 'stopped' }>): BatchLine => {
  const before = answer.kind === 'planned' ? answer.before : [];
  return { ...line, title: titleOf(line, before), state: answer.kind, before, reason: answer.kind === 'planned' ? null : answer.reason };
};
