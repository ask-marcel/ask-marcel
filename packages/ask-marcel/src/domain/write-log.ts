import type { FileLine } from './batch-file.ts';
import type { Change } from './changes.ts';
import { isLeftOut } from './read-border.ts';
import { jsonFieldsOf } from './utilities/json-fields.ts';

// One line of `.marcel/writes.jsonl`: a write that the skill made (a draft, a move, a task).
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

// The item that changed: its Graph ids, and the time of its last change in Microsoft 365 when its note says it.
export type ChangedItem = { readonly ids: ReadonlyArray<string>; readonly changedAt?: number };
export const NO_ITEM: ChangedItem = { ids: [] };

// The write tool answers after the write, and the run adds the line of the log after that.
const NEAR_MS = 5 * 60_000;

// Whose change it is. A change that a write after the cursor names by its key or its path is the skill's own change: not
// news, and not an owner change. An id of a task or an event is not enough: a colleague can change the item after the
// write. So its last change must be close to the write, and with no such time the answer is `maybe`.
type Maker = 'own' | 'maybe' | 'other';
const makerAfter = (change: Change, item: ChangedItem, writes: ReadonlyArray<OwnWrite>, cursor: number): Maker => {
  const recent = writes.filter((write) => write.at > cursor);
  const byId = recent.filter((write) => item.ids.some((id) => id !== '' && id === write.id));
  if (recent.some((write) => (change.source === 'mail' ? write.key === change.key : write.path === change.path))) return 'own';
  if (byId.length === 0) return 'other';
  if (change.source === 'mail') return 'own';
  const { changedAt } = item;
  if (changedAt === undefined) return 'maybe';
  return byId.some((write) => changedAt <= write.at + NEAR_MS) ? 'own' : 'other';
};

// `readTo`: up to where the last closed run had read this source (`read-border.ts`). A write between it and the cursor can come
// into the copy only now, or an earlier plan showed it already. So it never hides a change: the change gets the mark.
export const makerOf = (change: Change, item: ChangedItem, writes: ReadonlyArray<OwnWrite>, cursor: number, readTo = cursor): Maker => {
  const maker = makerAfter(change, item, writes, cursor);
  if (maker !== 'other' || !isLeftOut(change)) return maker;
  const between = writes.filter((write) => write.at <= cursor);
  return makerAfter(change, item, between, readTo) === 'other' ? 'other' : 'maybe';
};

const TIME_LINE = /^last_modified: "?([^"]+)"?$/;
const ID_LINE = /^(?:task_id|event_id): (.+)$/;

export const frontMatterOf = (note: string): ReadonlyArray<string> => {
  const [first, ...lines] = note.split(/\r?\n/);
  return lines.slice(0, first === '---' ? Math.max(lines.indexOf('---'), 0) : 0);
};

// The id of the task or the event in the front matter of a store note. The store puts quotes around some values.
export const noteIdsOf = (note: string): ReadonlyArray<string> => frontMatterOf(note).flatMap((line) => ID_LINE.exec(line)?.[1]?.replace(/^"(.*)"$/, '$1') ?? []);

// The ids and the last change of the item of a note. A card of Planner has no such time.
export const changedItemOf = (note: string): ChangedItem => {
  const changedAt = frontMatterOf(note)
    .map((line) => Date.parse(TIME_LINE.exec(line)?.[1] ?? ''))
    .find((time) => !Number.isNaN(time));
  return { ids: noteIdsOf(note), ...(changedAt !== undefined && { changedAt }) };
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
