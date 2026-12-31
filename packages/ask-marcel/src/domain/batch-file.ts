import { areMessages } from './move-list.ts';
import type { Result } from './result.ts';
import { err, ok } from './result.ts';
import { isTime } from './run-state.ts';
import { jsonFieldsOf } from './utilities/json-fields.ts';
import type { BatchLine } from './write-batch.ts';
import { refusedTarget } from './write-batch.ts';
import type { AskedWrite } from './write-ops.ts';
import { checkedWrite } from './write-ops.ts';

// `.marcel/writes/<id>.json`: the batch of `write plan`, and the state of each line while `write apply` writes it.
// `write apply` saves the file before and after each write, so a stop in the middle never loses a write.

// planned, refused: from `write plan`. left-out: the owner took it out. started: the write started and the file has no
// answer yet. unknown: the write possibly changed Microsoft 365. done, partial: the write changed all, or a part. stayed:
// the item is where it was (a dry run that differs, a newer mail, no change). failed: Microsoft 365 refused the write.
// undoing: the undo started and the file has no answer yet. undone, undo-partial: the undo put back all, or a part.
export type LineState = 'planned' | 'refused' | 'left-out' | 'started' | 'unknown' | 'done' | 'partial' | 'stayed' | 'failed' | 'undoing' | 'undone' | 'undo-partial';

// The ids before and after one change, for `write undo` and the write log.
export type LineChange = { readonly before: unknown; readonly after: unknown };

// One change of the last undo: the ids after the write, the status of the undo, and the new ids (`now`).
export type UndoItem = { readonly after: unknown; readonly status: string; readonly reason: string | null; readonly now: unknown };

// The last undo of a line. `logged` is true when the write log has the items that came back.
export type LineUndo = { readonly at: string; readonly reason: string | null; readonly items: ReadonlyArray<UndoItem>; readonly logged: boolean };

export type FileLine = Omit<BatchLine, 'state'> & {
  readonly state: LineState;
  readonly runId: string | null;
  readonly writtenAt: string | null;
  readonly changes: ReadonlyArray<LineChange>;
  // True when the write log has the lines of this write.
  readonly logged: boolean;
  readonly undo: LineUndo | null;
};

export type Batch = {
  readonly version: 1;
  readonly id: string;
  readonly run: string;
  readonly collectStartedAt: string;
  readonly collectedAt: string;
  // The process that writes the batch now, and the time of its last save. Null when no process writes it.
  readonly apply: { readonly pid: number; readonly at: string } | null;
  readonly lines: ReadonlyArray<FileLine>;
};

type Refusal = { readonly message: string };

const STATES: ReadonlySet<unknown> = new Set(['planned', 'refused', 'left-out', 'started', 'unknown', 'done', 'partial', 'stayed', 'failed', 'undoing', 'undone', 'undo-partial']);

const NOT_A_BATCH: Refusal = { message: 'not a write batch of this version' };

type Fields = Readonly<Record<string, unknown>>;

const fieldsOf = (value: unknown): Fields => new Object(value) as Fields;
const textOrNull = (value: unknown): string | null => (typeof value === 'string' ? value : null);
const isText = (value: unknown): value is string => typeof value === 'string' && value !== '';

const changesOf = (value: unknown): ReadonlyArray<LineChange> =>
  Array.isArray(value) ? value.map((change) => ({ before: fieldsOf(change)['before'], after: fieldsOf(change)['after'] })) : [];

const itemOf = (value: unknown): UndoItem => {
  const { after, status, reason, now = null } = fieldsOf(value);
  return { after, status: String(status), reason: textOrNull(reason), now };
};

// The result of the last undo is for the owner and the write log only: no write depends on it.
const undoOf = (value: unknown): LineUndo | null => {
  const { at, reason, items, logged } = fieldsOf(value);
  if (!isTime(at)) return null;
  return { at, reason: textOrNull(reason), items: Array.isArray(items) ? items.map((item) => itemOf(item)) : [], logged: logged === true };
};

type Write = Pick<FileLine, 'kind' | 'command' | 'options' | 'op' | 'thread' | 'from' | 'last' | 'messages'>;

// A move takes its folder from `options.to` only, and the command is always the move.
const moveOf = (fields: Fields): Result<Write, Refusal> => {
  const { to } = fieldsOf(fields['options']);
  const { thread, from, last, messages } = fields;
  if (!isText(to) || !isText(thread) || !isText(from) || !isTime(last) || !areMessages(messages)) return err({ message: 'is not a mail move' });
  return ok({ kind: 'move', command: 'move-mail-message', options: { to }, op: null, thread, from, last, messages });
};

const writeOf = (fields: Fields): Result<Write, Refusal> => {
  if (fields['kind'] === 'move') return moveOf(fields);
  const write = checkedWrite(fields['kind'] as AskedWrite['kind'], fields);
  if (!write.ok) return write;
  const { kind, command, options, op } = write.value;
  return ok({ kind, command, options, op, thread: null, from: null, last: null, messages: [] });
};

const KINDS: ReadonlySet<unknown> = new Set(['task', 'calendar', 'move']);

const isComplete = (fields: Fields): boolean =>
  KINDS.has(fields['kind']) && typeof fields['title'] === 'string' && typeof fields['why'] === 'string' && Array.isArray(fields['before']);

// The command and the options come from the checks, not from the file: an agent can edit the file.
const lineOf = (value: unknown, n: number): Result<FileLine, Refusal> => {
  const fields = fieldsOf(value);
  if (fields['n'] !== n) return err({ message: 'the lines are not in order' });
  if (!STATES.has(fields['state'])) return err({ message: `unknown state ${String(fields['state'])}` });
  if (!isComplete(fields)) return err({ message: 'is not complete' });
  const write = writeOf(fields);
  if (!write.ok) return write;
  const line = {
    n,
    ...write.value,
    title: String(fields['title']),
    why: String(fields['why']),
    state: fields['state'] as LineState,
    before: fields['before'] as ReadonlyArray<unknown>,
    reason: textOrNull(fields['reason']),
    runId: textOrNull(fields['runId']),
    writtenAt: textOrNull(fields['writtenAt']),
    changes: changesOf(fields['changes']),
    logged: fields['logged'] === true,
    undo: undoOf(fields['undo']),
  };
  // A refused line is never written: its target can stay in the file for the owner to read.
  const target = line.state === 'refused' ? undefined : refusedTarget(line);
  return target === undefined ? ok(line) : err({ message: target });
};

const applyOf = (value: unknown): Result<Batch['apply'], Refusal> => {
  if (value === undefined || value === null) return ok(null);
  const { pid, at } = fieldsOf(value);
  return Number.isSafeInteger(pid) && isTime(at) ? ok({ pid: Number(pid), at }) : err(NOT_A_BATCH);
};

const isHead = (fields: Fields): boolean =>
  fields['version'] === 1 && isText(fields['id']) && isText(fields['run']) && isTime(fields['collectStartedAt']) && isTime(fields['collectedAt']);

export const parseBatch = (text: string): Result<Batch, Refusal> => {
  const fields = jsonFieldsOf(text);
  const { id, run, collectStartedAt, collectedAt, lines } = fields;
  if (!isHead(fields) || !Array.isArray(lines)) return err(NOT_A_BATCH);
  const apply = applyOf(fields['apply']);
  if (!apply.ok) return apply;
  const read: FileLine[] = [];
  for (const [at, value] of lines.entries()) {
    const line = lineOf(value, at + 1);
    if (!line.ok) return err({ message: `line ${at + 1}: ${line.error.message}` });
    read.push(line.value);
  }
  return ok({ version: 1, id: String(id), run: String(run), collectStartedAt: String(collectStartedAt), collectedAt: String(collectedAt), apply: apply.value, lines: read });
};

const WRITTEN: Readonly<Partial<Record<LineState, string>>> = {
  done: 'write undo puts it back, not --without',
  partial: 'write undo puts it back, not --without',
  started: 'it is possibly written: look at the item',
  unknown: 'it is possibly written: look at the item',
  undoing: 'write apply passes over it',
  undone: 'write apply passes over it',
  'undo-partial': 'write apply passes over it',
};

// The lines that the owner takes out with `--without`. A refused line stays refused.
export const leaveOut = (batch: Batch, numbers: ReadonlyArray<number>): Result<Batch, Refusal> => {
  for (const n of numbers) {
    const line = batch.lines.find((one) => one.n === n);
    if (line === undefined) return err({ message: `the batch has no line ${n}` });
    const written = WRITTEN[line.state];
    if (written !== undefined) return err({ message: `line ${n} is ${line.state}: ${written}` });
  }
  const lines = batch.lines.map((line) => (numbers.includes(line.n) && line.state !== 'refused' ? { ...line, state: 'left-out' as const } : line));
  return ok({ ...batch, lines });
};

// A line that started and has no answer in the file: the process stopped during the write.
export const resumed = (batch: Batch): Batch => ({
  ...batch,
  lines: batch.lines.map((line) => (line.state === 'started' ? { ...line, state: 'unknown', reason: 'the write started and gave no answer: look at the item' } : line)),
});

const OPEN: ReadonlySet<LineState> = new Set(['planned', 'failed', 'stayed']);

// A line that this start can write: it never changed Microsoft 365.
export const isOpen = (line: FileLine): boolean => OPEN.has(line.state);

// An agent writes the fields of a task new in each run: their order says nothing. The order of a list does.
const byName = (_name: string, value: unknown): unknown => {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return value;
  return Object.fromEntries(Object.entries(value).toSorted(([one], [other]) => one.localeCompare(other)));
};
// What a line writes: two lines with the same key are the same write.
type SameWrite = Pick<FileLine, 'command' | 'options' | 'op' | 'messages'>;
const keyOf = (line: SameWrite): string => JSON.stringify([line.command, line.options, line.op, line.messages.map((message) => message.id)], byName);

const REPEATS: Readonly<Partial<Record<LineState, string>>> = {
  done: 'did this line',
  partial: 'did a part of this line',
  started: 'possibly did this line',
  unknown: 'possibly did this line',
  undoing: 'possibly did this line',
  'undo-partial': 'did a part of this line',
};

// A new task with a date.
const isDatedAdd = ({ command, op, options }: SameWrite): boolean =>
  command === 'create-planner-task' ? options['due'] !== undefined : op?.['op'] === 'add' && op['due'] !== undefined;

// Why a line must not be written again: a different batch did it, or possibly did it.
export const repeatOf = (line: FileLine, others: ReadonlyArray<Batch>): string | undefined => {
  const key = keyOf(line);
  for (const other of others) {
    const same = other.lines.find((one) => REPEATS[one.state] !== undefined && keyOf(one) === key);
    if (same !== undefined) return `the batch ${other.id} ${REPEATS[same.state] ?? ''}`;
  }
  return undefined;
};

const MADE: ReadonlySet<LineState> = new Set(['done', 'partial']);

// Why a new task with a date must not be made again: a batch of an earlier run made exactly this one, and Microsoft 365 does not look for a
// copy. Only a write that was made counts, not one with no sure answer. The owner can want it again after he deleted it.
export const madeBefore = (line: SameWrite, others: ReadonlyArray<Batch>): string | undefined => {
  if (!isDatedAdd(line)) return undefined;
  const key = keyOf(line);
  const other = others.find(({ lines }) => lines.some((one) => MADE.has(one.state) && keyOf(one) === key));
  return other === undefined
    ? undefined
    : `the batch ${other.id} made this task already. If the owner deleted it and says yes to a new one, propose it with another title or date, or he makes it by hand`;
};

// Why a new task with a date must not be made: a line before it in the same batch makes exactly this one. A refused line makes nothing.
export const twiceIn = (line: SameWrite, before: ReadonlyArray<SameWrite & { readonly n: number; readonly state: LineState }>): string | undefined => {
  if (!isDatedAdd(line)) return undefined;
  const key = keyOf(line);
  const same = before.find((one) => one.state !== 'refused' && keyOf(one) === key);
  return same === undefined ? undefined : `line ${same.n} of this batch makes the same task already`;
};
