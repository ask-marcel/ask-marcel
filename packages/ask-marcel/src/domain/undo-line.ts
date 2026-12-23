import type { FileLine, LineState, LineUndo, UndoItem } from './batch-file.ts';
import { jsonFieldsOf } from './utilities/json-fields.ts';
import { SIGN_IN_CODES } from './write-batch.ts';

// The undo of one line of a batch: `undo <runId>` of `ask-marcel-office-write`. The write tool checks each change
// before it puts it back, and passes over an item that changed after the run. Thus a second undo of a line is safe.

export type UndoAnswer =
  // The answer of the write tool: one item for each change of the run.
  // `recorded` is false when the journal of the write tool could not record the undo.
  | { readonly kind: 'answered'; readonly items: ReadonlyArray<UndoItem>; readonly complete: boolean; readonly reason: string | null; readonly recorded: boolean }
  // The journal of the write tool says that each change is undone.
  | { readonly kind: 'all-undone' }
  // The run is too old or not in the journal: the undo changed nothing.
  | { readonly kind: 'kept'; readonly reason: string }
  // The undo possibly put back a part: the next start does it again.
  | { readonly kind: 'unknown'; readonly reason: string }
  // No sign-in: no later line can pass.
  | { readonly kind: 'stopped'; readonly message: string };

type Fields = Readonly<Record<string, unknown>>;

const fieldsOf = (value: unknown): Fields => new Object(value) as Fields;

const NO_ANSWER: UndoAnswer = { kind: 'unknown', reason: 'ask-marcel-office-write gave no answer that the code can read' };
const NOT_RECORDED = 'the journal of the write tool does not know this undo';
const AT_THE_STOP = 'possibly put back at the stop: look at the item';

const itemOf = (value: unknown): UndoItem => {
  const { after, status, reason, now = null } = fieldsOf(value);
  return { after, status: String(status), reason: typeof reason === 'string' ? reason : null, now };
};

// The statuses of an item that is (or will be) back: the dry run says will-undo, the undo says undone.
const isBack = (item: UndoItem, apply: boolean): boolean => item.status === 'already-undone' || item.status === (apply ? 'undone' : 'will-undo');

const reasonOf = (items: ReadonlyArray<UndoItem>, apply: boolean, recorded: boolean): string | null => {
  const reasons = items.filter((item) => !isBack(item, apply)).map((item) => `${item.status}: ${item.reason ?? 'no reason'}`);
  const all = recorded ? reasons : [...reasons, NOT_RECORDED];
  return all.length === 0 ? null : all.join('; ');
};

const readError = ({ error, errorCode }: Fields): UndoAnswer => {
  if (typeof error !== 'string') return NO_ANSWER;
  if (errorCode === 'run_already_undone') return { kind: 'all-undone' };
  if (errorCode === 'run_expired' || errorCode === 'run_not_found') return { kind: 'kept', reason: error };
  return SIGN_IN_CODES.has(errorCode) ? { kind: 'stopped', message: error } : { kind: 'unknown', reason: error };
};

// `apply`: the answer of `undo <runId> --apply`. Else the answer of the dry run of the undo.
export const readUndoAnswer = (text: string, apply: boolean): UndoAnswer => {
  const answer = jsonFieldsOf(text);
  if (answer['ok'] !== true) return readError(answer);
  const { changes, warning } = fieldsOf(answer['data']);
  if (!Array.isArray(changes)) return NO_ANSWER;
  const items = changes.map((change) => itemOf(change));
  const recorded = typeof warning !== 'string';
  return { kind: 'answered', items, complete: items.every((item) => isBack(item, apply)), reason: reasonOf(items, apply, recorded), recorded };
};

// After a stop in the middle, an item that is not where the run put it was possibly put back by the undo that stopped.
const atTheStop = (item: UndoItem): UndoItem => (item.status === 'changed' || item.status === 'missing' ? { ...item, reason: AT_THE_STOP } : item);

// The line after the answer of `undo <runId> --apply`. `line` is the line before the undo started.
export const afterUndo = (line: FileLine, answer: Exclude<UndoAnswer, { readonly kind: 'stopped' }>, at: string): FileLine => {
  if (answer.kind === 'all-undone') return { ...line, state: 'undone', undo: { at, reason: 'the write tool had put it back before', items: [], logged: true } };
  const earlier: LineUndo = line.undo ?? { at, reason: null, items: [], logged: true };
  if (answer.kind === 'kept') return { ...line, undo: { ...earlier, at, reason: answer.reason } };
  if (answer.kind === 'unknown') return { ...line, state: 'undoing', undo: { ...earlier, at, reason: answer.reason } };
  const items = line.state === 'undoing' ? answer.items.map((item) => atTheStop(item)) : answer.items;
  const state: LineState = answer.complete ? 'undone' : 'undo-partial';
  return { ...line, state, undo: { at, reason: reasonOf(items, true, answer.recorded), items, logged: false } };
};

const UNDOABLE: ReadonlySet<LineState> = new Set(['done', 'partial', 'undo-partial', 'undoing']);
const POSSIBLY_WRITTEN: ReadonlySet<LineState> = new Set(['unknown', 'started']);

// A line that `write undo` can put back: a write with a run id of the write tool.
export const isUndoable = (line: FileLine): boolean => line.runId !== null && UNDOABLE.has(line.state);

// A line that possibly changed Microsoft 365 and that no undo can put back: the owner looks at the item.
export const hasNoUndo = (line: FileLine): boolean => POSSIBLY_WRITTEN.has(line.state) || (line.runId === null && (line.state === 'done' || line.state === 'partial'));

type LogLine = Readonly<Record<string, unknown>>;

const kindOf = (line: FileLine): string => {
  if (line.kind === 'calendar') return line.command === 'create-calendar-draft' ? 'calendar-draft-removed' : 'calendar-draft-changed-back';
  return line.command === 'create-planner-task' || line.op?.['op'] === 'add' ? 'task-removed' : 'task-changed-back';
};

// The lines of the write log for the items that the last undo put back, so that `changes` does not read them as a
// change of the owner: a mail by its key, back in its folder of before; a task or a calendar draft by its id. The
// time of each line is the time of the undo.
export const undoLogLinesOf = (line: FileLine, batch: string): ReadonlyArray<LogLine> => {
  if (line.undo === null) return [];
  const common = { at: line.undo.at, batch, runId: line.runId };
  return line.undo.items.flatMap((item): ReadonlyArray<LogLine> => {
    if (item.status !== 'undone') return [];
    const after = fieldsOf(item.after);
    if (line.kind !== 'move') return [{ ...common, kind: kindOf(line), id: after['eventId'] ?? after['taskId'] }];
    const change = line.changes.find((one) => fieldsOf(one.after)['messageId'] === after['messageId']);
    const message = line.messages.find((one) => one.id === fieldsOf(change?.before)['messageId']);
    return message === undefined ? [] : [{ ...common, kind: 'mail-moved-back', key: message.key, folder: line.from }];
  });
};
