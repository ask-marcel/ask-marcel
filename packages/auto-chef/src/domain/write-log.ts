import type { FileLine } from './batch-file.ts';
import type { Change } from './changes.ts';
import { jsonFieldsOf } from './utilities/json-fields.ts';

// One line of `.auto-chef/writes.jsonl`: a write that the skill made (a draft, a move, a task).
// `key` names a message (its `internet_message_id`), `path` a note of the store, and `id` a task, an event or a message
// by its Microsoft Graph id: the one name that the write tool gives before the next sync makes a note.
export type OwnWrite = { readonly at: number; readonly key: unknown; readonly path: unknown; readonly id: unknown };

// The time of one line of the log. A line with no time gives NaN, which is never after a cursor.
export const writeTimeOf = (line: string): number => Date.parse(String(jsonFieldsOf(line).at));

export const parseWriteLog = (text: string): ReadonlyArray<OwnWrite> =>
  text.split('\n').map((line) => {
    const fields = jsonFieldsOf(line);
    return { at: writeTimeOf(line), key: fields.key, path: fields.path, id: fields.id };
  });

// A change that a write after the cursor names is the skill's own change: not news, and not an owner change. `ids`: the
// Graph ids of the item that changed.
export const isOwnChange = (change: Change, ids: ReadonlyArray<string>, writes: ReadonlyArray<OwnWrite>, cursor: number): boolean =>
  writes.some(
    (write) => write.at > cursor && (ids.some((id) => id !== '' && id === write.id) || (change.source === 'mail' ? write.key === change.key : write.path === change.path))
  );

const ID_LINE = /^(?:task_id|event_id): (.+)$/;

// The id of the task or the event in the front matter of a store note. decant puts quotes around some values.
export const noteIdsOf = (note: string): ReadonlyArray<string> => {
  const [first, ...lines] = note.split(/\r?\n/);
  const end = first === '---' ? Math.max(lines.indexOf('---'), 0) : 0;
  return lines.slice(0, end).flatMap((line) => ID_LINE.exec(line)?.[1]?.replace(/^"(.*)"$/, '$1') ?? []);
};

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
