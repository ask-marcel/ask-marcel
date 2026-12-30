import { shownNameOf } from './failed-part.ts';
import { oneLine } from './synced-source.ts';
import type { Told } from './told.ts';
import { asClosed, asShown, toldIn } from './told.ts';
import { jsonFieldsOf } from './utilities/json-fields.ts';

// An update of ask-marcel-office-sync ends by itself after its time. A conversation that is too large for one update, and mail that it did
// not reach, then wait for the next one. The update ends well, so only its problem file names them. The owner hears of each one time:
// `.marcel/waiting-mail.json` keeps what a plan told.

export type WaitingMail = { readonly kind: string; readonly key: string; readonly line: string };
// `waits`: the last update left it. The others came in, and the file only remembers that a plan told them.
type ToldMail = Told & { readonly key: string; readonly line: string; readonly waits: boolean };
type Run = { readonly startedAt: string; readonly pending: string };

const VERSION = 1;
const MAILBOX = 'mailbox';
const KINDS: ReadonlySet<unknown> = new Set([MAILBOX, 'group']);
const PARTLY_READ = /^(\d+) of (\d+) messages are read, and its note is not written yet/;
const NOT_REACHED = /^not read yet, because the time of its source in this run was over/;
const COUNTED = /^(\d+) (conversation|thread|folder)s?$/;
// A row can only count what an update did not reach. The number is another one in each update, so the key has only the word.
const itemKeyOf = (item: string): string => COUNTED.exec(item)?.[2] ?? item;

const PLAN_LINES = 5;
// A conversation that gets mail each day can wait, end and wait again. Within this time the owner does not hear of it a second time.
const REMEMBERED_MS = 30 * 86_400_000;

type Row = { readonly kind: string; readonly source: string; readonly item: string; readonly message: string };

const rowIn = (line: string): Row | undefined => {
  const { version, source_kind: kind, source, list, item, message } = jsonFieldsOf(line);
  if (version !== VERSION || list !== 'failed' || typeof source !== 'string' || typeof item !== 'string' || !KINDS.has(kind)) return undefined;
  return { kind: String(kind), source: oneLine(source), item: oneLine(item), message: String(message) };
};

const ofGroup = ({ kind, source }: Row): string => (kind === MAILBOX ? '' : ` of the group ${shownNameOf({ kind, source })}`);

const partlyRead = (row: Row): string | undefined => {
  const found = PARTLY_READ.exec(row.message);
  if (found === null) return undefined;
  const [, read, total] = found;
  const name = shownNameOf({ kind: row.kind, source: row.item.replace('thread ', '') });
  const why = `It is too large for one update: ${read} of its ${total} messages are read. Each update goes on with it, and new mail comes first. Until then, read it in Outlook.`;
  return `- **Not complete in your copy: the conversation "${name}"${ofGroup(row)}.** ${why}`;
};

const notReached = (row: Row): string | undefined => {
  const found = NOT_REACHED.test(row.message) ? COUNTED.exec(row.item) : null;
  if (found === null) return undefined;
  const [, count, word] = found;
  const what = `${count} ${word === 'folder' ? 'folder' : 'conversation'}${count === '1' ? '' : 's'}${row.kind === MAILBOX ? ' of your mailbox' : ofGroup(row)}`;
  return `- **Not read yet: ${what}.** The last update had no time left for this. The next one goes on.`;
};

const mailIn = (text: string): ReadonlyArray<WaitingMail> => {
  const row = rowIn(text);
  if (row === undefined) return [];
  const line = partlyRead(row) ?? notReached(row);
  return line === undefined ? [] : [{ kind: row.kind, key: JSON.stringify([row.kind, row.source, itemKeyOf(row.item)]), line }];
};

export const waitingMailIn = (problems: string): ReadonlyArray<WaitingMail> => problems.split('\n').flatMap((line) => mailIn(line));

// What waits now. A small update after the complete one asks for the mailbox again and for no group, so its answer for the mailbox counts.
export const waitingNow = (complete: string, small: string | undefined): ReadonlyArray<WaitingMail> => {
  const before = waitingMailIn(complete);
  if (small === undefined) return before;
  return [...waitingMailIn(small), ...before.filter(({ kind }) => kind !== MAILBOX)];
};

const toldMailIn = (value: unknown): ToldMail => {
  const fields = new Object(value) as Readonly<Record<string, unknown>>;
  return { key: String(fields['key']), line: String(fields['line']), waits: fields['waits'] === true, ...toldIn(fields) };
};

const parsed = (text: string): ReadonlyArray<ToldMail> => {
  const { mails } = jsonFieldsOf(text);
  return Array.isArray(mails) ? mails.map((one) => toldMailIn(one)) : [];
};
const textOf = (mails: ReadonlyArray<ToldMail>): string => `${JSON.stringify({ mails }, undefined, 2)}\n`;

const isRemembered = ({ shownIn, closed }: ToldMail, startedAt: string): boolean => closed && Date.parse(startedAt) - Date.parse(String(shownIn)) < REMEMBERED_MS;

// The text of the file after an update, with the mark of this run on each one that it must tell.
export const waitingMailAfter = (before: string, now: ReadonlyArray<WaitingMail>, { startedAt, pending }: Run): string => {
  const known = new Map(parsed(before).map((one) => [one.key, one]));
  const waiting = now.map(({ key, line }) => asShown({ shownIn: null, closed: false, ...known.get(key), key, line, waits: true }, startedAt, pending));
  const keys = new Set(waiting.map(({ key }) => key));
  return textOf([
    ...waiting,
    ...known
      .values()
      .filter((one) => !keys.has(one.key) && isRemembered(one, startedAt))
      .map((one) => ({ ...one, waits: false })),
  ]);
};

export const closedWaitingMail = (before: string, startedAt: string): string => textOf(parsed(before).map((one) => asClosed(one, startedAt)));

// The lines for the plan of this run. `changes` marked them.
export const waitingMailLines = (text: string, { startedAt }: Pick<Run, 'startedAt'>): ReadonlyArray<string> => {
  const lines = parsed(text).flatMap(({ line, shownIn }) => (shownIn === startedAt ? line : []));
  return lines.length > PLAN_LINES ? [...lines.slice(0, PLAN_LINES), `- **Not complete in your copy:** and ${lines.length - PLAN_LINES} more.`] : lines;
};

// Also when a plan told it before: the mail of this plan is then not complete.
export const hasWaitingMail = (text: string): boolean => parsed(text).some(({ waits }) => waits);

export const withWaitingMail = (digest: string, lines: ReadonlyArray<string>): string => {
  if (lines.length === 0) return digest;
  const live = 'When this run needs one of these conversations, read it live with `ask-marcel-office-read`.';
  const plan = 'Do not stop this run as one with nothing new: make the plan.';
  const section = ['## Tell the owner: mail that is not complete in the copy', '', ...lines, '', live, plan].join('\n');
  return digest.replace('\n\n', () => `\n\n${section}\n\n`);
};
