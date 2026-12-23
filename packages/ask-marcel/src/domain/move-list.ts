import type { CleanUp, MoveChoice } from './clean-up.ts';
import { isInboxFolder } from './folder-rules.ts';
import { threadOf } from './inbox-list.ts';
import type { IndexedMessage } from './message-index.ts';
import type { Result } from './result.ts';
import { err, ok } from './result.ts';
import { isTime } from './run-state.ts';
import { jsonFieldsOf } from './utilities/json-fields.ts';

// `<run>/moves.json`: each mail move that the run proposes, with the ids of its messages. The agent names the thread
// and the target. The code finds the messages in the index of the store: no person and no agent matches a subject.

// `id`: the Graph id, for the move. `key`: the `internet_message_id`, which stays the same after the move.
export type MovedMessage = { readonly id: string; readonly key: string };

export type PlannedMove = {
  readonly thread: string;
  readonly subject: string;
  readonly from: string;
  readonly to: string;
  readonly rule: string | null;
  readonly summary: string;
  // The time of the newest message of the thread in any folder, no draft: a later message keeps the thread where it is.
  readonly last: string;
  readonly messages: ReadonlyArray<MovedMessage>;
};

export type MoveList = { readonly version: 1; readonly at: string; readonly moves: ReadonlyArray<PlannedMove> };

// The name of a source in the list, and the folders that it stands for.
type Source = { readonly name: string; readonly folders: ReadonlyArray<string> };
type Asked = { readonly choice: MoveChoice; readonly source: Source };

const refuse = (problem: string): Result<never, { readonly message: string }> => err({ message: `cleanUp: ${problem}` });

const moveOf = ({ choice, source }: Asked, messages: ReadonlyArray<IndexedMessage>): Result<PlannedMove, { readonly message: string }> => {
  const thread = messages.filter((message) => threadOf(message) === choice.thread && message.direction !== 'draft').toSorted((a, b) => Date.parse(a.utc) - Date.parse(b.utc));
  const inSource = thread.filter((message) => isInboxFolder(source.folders, message.folder));
  const newest = thread.at(-1);
  if (newest === undefined || inSource.length === 0) return refuse(`${choice.thread} has no message in ${source.name} now`);
  const moved = inSource.map((message) => ({ id: message.messageId ?? '', key: message.key }));
  if (moved.some((message) => message.id === '')) return refuse(`${choice.thread} has a message with no id in the store`);
  const { folder: to, rule, summary } = choice;
  return ok({ thread: choice.thread, subject: newest.subject, from: source.name, to, rule, summary, last: newest.utc, messages: moved });
};

// `inboxFolders`: the folders with the role inbox. One move with no id refuses the whole list.
export const moveListOf = (
  cleanUp: CleanUp | null,
  messages: ReadonlyArray<IndexedMessage>,
  inboxFolders: ReadonlyArray<string>,
  at: string
): Result<MoveList, { readonly message: string }> => {
  const inbox: Source = { name: 'Inbox', folders: inboxFolders };
  const asked: ReadonlyArray<Asked> = [
    ...(cleanUp?.moves ?? []).map((choice) => ({ choice, source: inbox })),
    ...(cleanUp?.otherMoves ?? []).map((choice) => ({ choice, source: { name: choice.from, folders: [choice.from] } })),
  ];
  const moves: PlannedMove[] = [];
  for (const one of asked) {
    const move = moveOf(one, messages);
    if (!move.ok) return move;
    moves.push(move.value);
  }
  return ok({ version: 1, at, moves });
};

export const moveListText = (list: MoveList): string => `${JSON.stringify(list, undefined, 2)}\n`;

const fieldsOf = (value: unknown): Readonly<Record<string, unknown>> => new Object(value) as Readonly<Record<string, unknown>>;
const isText = (value: unknown): boolean => typeof value === 'string' && value !== '';

const MOVE_TEXTS = ['thread', 'from', 'to', 'summary'];

// A Graph id has no white space: an id with a line break would add a second id to the ids file of the move.
const isId = (value: unknown): boolean => typeof value === 'string' && /^\S+$/.test(value);

// One or more messages, each with its id and its key.
export const areMessages = (value: unknown): value is ReadonlyArray<MovedMessage> =>
  Array.isArray(value) && value.length > 0 && value.every((message) => isId(fieldsOf(message)['id']) && isText(fieldsOf(message)['key']));

const isPlannedMove = (value: unknown): value is PlannedMove => {
  const move = fieldsOf(value);
  if (MOVE_TEXTS.some((name) => !isText(move[name])) || typeof move['subject'] !== 'string' || !isTime(move['last'])) return false;
  return areMessages(move['messages']);
};

// The moves of `<run>/moves.json`, or undefined for a text that `plan` did not write: an agent can edit the file.
export const parseMoveList = (text: string): ReadonlyArray<PlannedMove> | undefined => {
  const { moves } = jsonFieldsOf(text);
  return Array.isArray(moves) && moves.every((move) => isPlannedMove(move)) ? moves : undefined;
};
