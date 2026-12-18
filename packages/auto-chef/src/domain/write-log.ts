import type { FileLine } from './batch-file.ts';
import type { Change } from './changes.ts';
import { jsonFieldsOf } from './utilities/json-fields.ts';

// One line of `.auto-chef/writes.jsonl`: a write that the skill made (a draft, a move, a task).
// `key` names a message (its `internet_message_id`), `path` a note of the store.
export type OwnWrite = { readonly at: number; readonly key: unknown; readonly path: unknown };

// The time of one line of the log. A line with no time gives NaN, which is never after a cursor.
export const writeTimeOf = (line: string): number => Date.parse(String(jsonFieldsOf(line).at));

export const parseWriteLog = (text: string): ReadonlyArray<OwnWrite> =>
  text.split('\n').map((line) => {
    const fields = jsonFieldsOf(line);
    return { at: writeTimeOf(line), key: fields.key, path: fields.path };
  });

// A change that a write after the cursor names is the skill's own change: not news, and not an owner change.
export const isOwnChange = (change: Change, writes: ReadonlyArray<OwnWrite>, cursor: number): boolean =>
  writes.some((write) => write.at > cursor && (change.source === 'mail' ? write.key === change.key : write.path === change.path));

const fieldsOf = (value: unknown): Readonly<Record<string, unknown>> => new Object(value) as Readonly<Record<string, unknown>>;

const kindOf = (line: FileLine): string => {
  if (line.kind === 'calendar') return line.command === 'create-calendar-draft' ? 'calendar-draft-created' : 'calendar-draft-changed';
  return line.command === 'create-planner-task' || line.op?.['op'] === 'add' ? 'task-added' : 'task-changed';
};

// The lines of the log for one write of `write apply`, one for each change: a moved mail by its key, a task or a
// calendar draft by its id. A mail that did not move has no change, so no line.
export const logLinesOf = (line: FileLine, batch: string, at: string): ReadonlyArray<Readonly<Record<string, unknown>>> =>
  line.changes.flatMap(({ before, after }): ReadonlyArray<Readonly<Record<string, unknown>>> => {
    const common = { at, batch, runId: line.runId };
    if (line.kind !== 'move') return [{ ...common, kind: kindOf(line), id: fieldsOf(after)['eventId'] ?? fieldsOf(after)['taskId'] }];
    const message = line.messages.find((one) => one.id === fieldsOf(before)['messageId']);
    return message === undefined ? [] : [{ ...common, kind: 'mail-moved', key: message.key, folder: line.options['to'] }];
  });
