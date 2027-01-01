import type { ItemChange, ItemOperation } from '../domain/item-ops.ts';
import { applyOperations, needsReplyProof, parseOperations } from '../domain/item-ops.ts';
import type { Item, ItemBook } from '../domain/items.ts';
import { EMPTY_BOOK, itemsFaultOf, parseItemBook, renderItemBook } from '../domain/items.ts';
import type { MailIndex } from '../domain/reply-proof.ts';
import { notesByConversation } from '../domain/reply-proof.ts';
import type { Result } from '../domain/result.ts';
import { err, ok } from '../domain/result.ts';
import type { Alone } from './alone.ts';
import { noMailOf } from './first-copy.ts';
import type { Clock } from './ports/clock.ts';
import type { Files, FilesError } from './ports/files.ts';
import type { Logger } from './ports/logger.ts';
import type { StepError } from './ports/step-error.ts';
import type { Store } from './ports/store.ts';

export type ItemsDeps = {
  readonly files: Files;
  // The ask-marcel-office-sync store, read only for the proof of a reply by mail.
  readonly store: Store;
  readonly clock: Clock;
  readonly logger: Logger;
  readonly home: string;
  readonly storeFolder: string;
};

export type ItemsSummary = { readonly file: string; readonly changes: ReadonlyArray<ItemChange>; readonly open: number };
export type OpenItems = { readonly file: string; readonly items: ReadonlyArray<Item> };

export type Items = {
  // Applies the operations file of the agent to the item file.
  readonly apply: (inputFile: string) => Promise<Result<ItemsSummary, StepError>>;
  // The open items, by number.
  readonly open: () => Promise<Result<OpenItems, StepError>>;
};

const STEP = 'items';

export const itemsPath = (home: string): string => `${home}/items.json`;

// Each command that reads the open work must say this, and not "no item yet".
export const notAFile = (path: string): string => `${path} is a folder, and the open work must be a file: move this folder to another place`;

// No item file: no item yet. An item file that cannot be read stops the command: a new file would lose each number.
export const readItemBook = async (files: Files, home: string): Promise<Result<ItemBook, StepError>> => {
  const path = itemsPath(home);
  const text = await files.readText(path);
  if (!text.ok && text.error.kind === 'not-found') {
    const folder = await files.listEntries(path);
    return folder.ok ? err({ step: STEP, cause: 'not-a-file', message: notAFile(path) }) : ok(EMPTY_BOOK);
  }
  if (!text.ok) return err({ step: STEP, cause: text.error.kind, message: text.error.message });
  const book = parseItemBook(text.value);
  if (book.ok) return book;
  return err({ step: STEP, cause: 'invalid-items', message: `cannot read the items in ${path}: ${itemsFaultOf(text.value)}` });
};

const countOf = (changes: ReadonlyArray<ItemChange>, result: ItemChange['result']): number => changes.filter((change) => change.result === result).length;

const noProof = (error: FilesError): Result<never, StepError> => err({ step: STEP, cause: error.kind, message: `cannot prove a reply by mail: ${error.message}` });

// With no mail in the store, a second look at its index does not help.
const NO_MAIL = {
  awaited: 'the mail is not in the copy yet.',
  refused: 'Ask Marcel has no access to your mail.',
  absent: 'your mail is not in the copy.',
} as const;

// Only a close by mail needs the message index and the thread list of the store.
const mailIndexFor = async (deps: ItemsDeps, operations: ReadonlyArray<ItemOperation>): Promise<Result<MailIndex | undefined, StepError>> => {
  if (!needsReplyProof(operations)) return ok(undefined);
  const meta = `${deps.storeFolder}/Mailbox/_meta`;
  const index = await deps.store.readMessageIndex(`${meta}/messages.jsonl`);
  if (!index.ok) {
    const noMail = index.error.kind === 'not-found' ? await noMailOf({ files: deps.files, store: deps.storeFolder, home: deps.home }) : undefined;
    return noProof(noMail === undefined ? index.error : { ...index.error, message: `${NO_MAIL[noMail]} Leave the item open, or close it by chat or other` });
  }
  const threads = await deps.files.readText(`${meta}/threads.jsonl`);
  return threads.ok ? ok({ messages: index.value.messages, notes: notesByConversation(threads.value) }) : noProof(threads.error);
};

const apply = async (deps: ItemsDeps, inputFile: string): Promise<Result<ItemsSummary, StepError>> => {
  const input = await deps.files.readText(inputFile);
  if (!input.ok) return err({ step: STEP, cause: input.error.kind, message: input.error.message });
  const operations = parseOperations(input.value);
  if (!operations.ok) return err({ step: STEP, cause: 'invalid-operation', message: operations.error.message });
  const book = await readItemBook(deps.files, deps.home);
  if (!book.ok) return book;
  const mail = await mailIndexFor(deps, operations.value);
  if (!mail.ok) return mail;
  const applied = applyOperations(book.value, operations.value, deps.clock.now().toISOString(), mail.value);
  if (!applied.ok) return err({ step: STEP, cause: 'invalid-operation', message: applied.error.message });
  const file = itemsPath(deps.home);
  const written = await deps.files.writeText(file, renderItemBook(applied.value.book));
  if (!written.ok) return err({ step: STEP, cause: written.error.kind, message: written.error.message });
  const { changes } = applied.value;
  const open = applied.value.book.items.filter((item) => item.state === 'open').length;
  deps.logger.info('items.changed', {
    created: countOf(changes, 'created'),
    updated: countOf(changes, 'updated'),
    reopened: countOf(changes, 'reopened'),
    closed: countOf(changes, 'closed'),
    open,
  });
  return ok({ file, changes, open });
};

const open = async (deps: ItemsDeps): Promise<Result<OpenItems, StepError>> => {
  const book = await readItemBook(deps.files, deps.home);
  if (!book.ok) return book;
  const items = book.value.items.filter((item) => item.state === 'open').toSorted((one, other) => one.id - other.id);
  return ok({ file: itemsPath(deps.home), items });
};

export const createItems = (deps: ItemsDeps): Items => ({
  apply: async (inputFile) => apply(deps, inputFile),
  open: async () => open(deps),
});

// One change of the item file at a time: helper agents can start `items --input` at the same moment.
export const createItemsAlone = (alone: Alone, items: Items): Items => ({ ...items, apply: async (inputFile) => alone(async () => items.apply(inputFile)) });
