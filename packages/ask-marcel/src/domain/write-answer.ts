import type { LineChange } from './batch-file.ts';
import { jsonFieldsOf } from './utilities/json-fields.ts';
import { SIGN_IN_CODES } from './write-batch.ts';

// The answer of one real write of `ask-marcel-office-write`. Only an answer that proves "no change" makes a line
// failed: each other error can come after the change (a network error, an answer that the tool cannot read).

export type WrittenState = 'done' | 'partial' | 'stayed' | 'failed' | 'unknown';

export type WriteAnswer =
  | { readonly kind: 'written'; readonly state: WrittenState; readonly runId: string | null; readonly reason: string | null; readonly changes: ReadonlyArray<LineChange> }
  // No later line can pass: a command that is off, or no sign-in.
  | { readonly kind: 'stopped'; readonly message: string };

// The refusals of Microsoft 365 that come before a change.
const REFUSALS: ReadonlySet<unknown> = new Set([
  'ErrorAccessDenied',
  'accessDenied',
  'Authorization_RequestDenied',
  'Forbidden',
  'ErrorItemNotFound',
  'itemNotFound',
  'NotFound',
  'ErrorInvalidRequest',
  'invalidRequest',
  'BadRequest',
  'ErrorInvalidIdMalformed',
  'TooManyRequests',
  'ApplicationThrottled',
  'activityLimitReached',
  'ErrorQuotaExceeded',
  'Conflict',
  'PreconditionFailed',
]);

// The write tool did not start: the work of an earlier move of the same task is open, or cannot be read, or the dates of the task did
// not come in the time zone of the mailbox. The tool reads them before the change.
const NOT_STARTED: ReadonlySet<unknown> = new Set(['todo_move_not_finished', 'work_running', 'work_unreadable', 'todo_dates_not_in_zone']);

type Fields = Readonly<Record<string, unknown>>;

const fieldsOf = (value: unknown): Fields => new Object(value) as Fields;
const listOf = (value: unknown): ReadonlyArray<unknown> => (Array.isArray(value) ? value : []);

const written = (state: WrittenState, reason: string | null, runId: string | null = null, changes: ReadonlyArray<LineChange> = []): WriteAnswer => ({
  kind: 'written',
  state,
  runId,
  reason,
  changes,
});

const NO_ANSWER = written('unknown', 'ask-marcel-office-write gave no answer that the code can read');

// `hint` is the next step that the tool gives, for example with which command to look when a lost answer possibly made the item.
const withHint = (reason: string, hint: unknown): string => (typeof hint === 'string' && hint !== '' ? `${reason} Next step: ${hint}` : reason);

const reasonsOf = (items: ReadonlyArray<unknown>, other: string): ReadonlyArray<string> =>
  items.map((item) => {
    const { reason, hint } = fieldsOf(item);
    return withHint(typeof reason === 'string' ? reason : other, hint);
  });

const readError = ({ error, errorCode, hint }: Fields): WriteAnswer => {
  if (typeof error !== 'string') return NO_ANSWER;
  if (errorCode === 'write_command_off' || SIGN_IN_CODES.has(errorCode)) return { kind: 'stopped', message: error };
  return written(REFUSALS.has(errorCode) || NOT_STARTED.has(errorCode) ? 'failed' : 'unknown', withHint(error, hint));
};

export const readWriteAnswer = (text: string): WriteAnswer => {
  const answer = jsonFieldsOf(text);
  if (answer['ok'] !== true) return readError(answer);
  const data = fieldsOf(answer['data']);
  if (!Array.isArray(data['changes'])) return NO_ANSWER;
  const changes = data['changes'].map((change) => ({ before: fieldsOf(change)['before'], after: fieldsOf(change)['after'] }));
  const runId = typeof data['runId'] === 'string' ? data['runId'] : null;
  const issues = [...reasonsOf(listOf(data['failed']), 'an item failed'), ...reasonsOf(listOf(data['skipped']), 'an item was passed over')];
  if (changes.length === 0) return written('stayed', issues.length === 0 ? 'the write made no change' : issues.join('; '), runId);
  // A write that the journal of the tool could not record has no run id: no undo can put it back.
  const warning = typeof data['warning'] === 'string' ? data['warning'] : 'the answer has no run id';
  const reasons = runId === null ? [...issues, `no undo: ${warning}`] : issues;
  return written(issues.length === 0 ? 'done' : 'partial', reasons.length === 0 ? null : reasons.join('; '), runId, changes);
};

// The commands of the batch that are not on in `config --list`, or undefined for a list that the code cannot read.
export const commandsOff = (text: string, needed: ReadonlyArray<string>): ReadonlyArray<string> | undefined => {
  const answer = jsonFieldsOf(text);
  const { commands } = fieldsOf(answer['data']);
  if (answer['ok'] !== true || !Array.isArray(commands)) return undefined;
  const on = new Set(commands.filter((command) => fieldsOf(command)['state'] === 'on').map((command) => fieldsOf(command)['name']));
  return needed.filter((name) => !on.has(name));
};
