import { shownNameOf } from './failed-part.ts';
import { oneLine } from './synced-source.ts';
import type { Told } from './told.ts';
import { asClosed, asShown, isDue, toldIn } from './told.ts';
import { jsonFieldsOf } from './utilities/json-fields.ts';

// An update of ask-marcel-office-sync ends by itself after its time. The mail that it had no time for then waits for the next one. The
// update ends well, so only its problem file says so, in the field `waits` of a row:
// - `conversation`: one that is too large for one update is partly read. The owner hears of it one time.
// - `not-read`: folders or conversations that the update did not come to. New mail can be in them, so each plan says it.
// - `file`: a file of a conversation that waits. No plan names it.
// `.marcel/waiting-mail.json` keeps this, and what a plan told.

export type WaitingMail = { readonly kind: string; readonly key: string; readonly line: string; readonly isCount: boolean };
// `waits`: the last update left it. The others came in, and the file only remembers that a plan told them.
type ToldMail = Told & Omit<WaitingMail, 'kind'> & { readonly waits: boolean };
type Run = { readonly startedAt: string; readonly pending: string };

const VERSION = 1;
const MAILBOX = 'mailbox';
const KINDS: ReadonlySet<unknown> = new Set([MAILBOX, 'group']);
const [HALF_READ, NOT_READ, FILE] = ['conversation', 'not-read', 'file'];

const PLAN_LINES = 5;
// A conversation that gets mail each day can wait, end and wait again. Within this time the owner does not hear of it a second time.
const REMEMBERED_MS = 30 * 86_400_000;

// Is this row of a problem file only about mail that a complete update would read on in? Then none is needed at once.
export const isHalfRead = (problem: string): boolean => [HALF_READ, FILE].includes(String(jsonFieldsOf(problem)['waits']));

// The word that names a row over the next updates. The number in the item of a count is another one each time.
export const itemKeyOf = ({ waits, what, item }: Readonly<Record<string, unknown>>): string => String(waits === NOT_READ ? what : item);

const halfRead = ({ subject, read, total }: Readonly<Record<string, unknown>>, where: string): string => {
  const name = typeof subject === 'string' && subject !== '' ? `the conversation "${shownNameOf({ kind: '', source: oneLine(subject) })}"` : 'a conversation with no known subject';
  const why = `It is too large for one update: ${String(read)} of its ${String(total)} messages are read. Each update goes on with it, and new mail comes first. Until then, read it in Outlook.`;
  return `- **Not complete in your copy: ${name}${where}.** ${why}`;
};

const notRead = ({ count, what }: Readonly<Record<string, unknown>>, where: string): string => {
  const word = what === 'folders' ? 'folder' : 'conversation';
  const places = `${String(count)} ${word}${count === 1 ? '' : 's'}${where === '' ? ' of your mailbox' : where}`;
  return `- **Not read yet: ${places}.** New mail can be missing from this plan. The next update goes on.`;
};

const mailIn = (text: string): ReadonlyArray<WaitingMail> => {
  const row = jsonFieldsOf(text);
  const { version, source_kind: kind, source, waits } = row;
  if (version !== VERSION || !KINDS.has(kind)) return [];
  const isCount = waits === NOT_READ;
  if (!isCount && waits !== HALF_READ) return [];
  const where = kind === MAILBOX ? '' : ` of the group ${shownNameOf({ kind: String(kind), source: oneLine(String(source)) })}`;
  return [{ kind: String(kind), key: JSON.stringify([kind, source, itemKeyOf(row)]), line: isCount ? notRead(row, where) : halfRead(row, where), isCount }];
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
  const { key, line, isCount, waits } = fields;
  return { key: String(key), line: String(line), isCount: isCount === true, waits: waits === true, ...toldIn(fields) };
};

const parsed = (text: string): ReadonlyArray<ToldMail> => {
  const { mails } = jsonFieldsOf(text);
  return Array.isArray(mails) ? mails.map((one) => toldMailIn(one)) : [];
};
const textOf = (mails: ReadonlyArray<ToldMail>): string => `${JSON.stringify({ mails }, undefined, 2)}\n`;

const isRemembered = ({ shownIn, closed }: ToldMail, startedAt: string): boolean => closed && Date.parse(startedAt) - Date.parse(String(shownIn)) < REMEMBERED_MS;

// The text of the file after an update, with the mark of this run on what it must tell: each count, and the first conversations that no plan
// told. The conversations after them wait for the next plan.
export const waitingMailAfter = (before: string, now: ReadonlyArray<WaitingMail>, { startedAt, pending }: Run): string => {
  const known = new Map(parsed(before).map((one) => [one.key, one]));
  const waiting = now.map(({ key, line, isCount }): ToldMail => {
    const old = isCount ? undefined : known.get(key);
    return { shownIn: null, closed: false, ...old, key, line, isCount, waits: true };
  });
  const due = waiting.filter((one) => !one.isCount && isDue(one, startedAt, pending)).map(({ key }) => key);
  const later = new Set(due.slice(PLAN_LINES));
  const marked = waiting.map((one) => (later.has(one.key) ? { ...one, shownIn: null, closed: false } : asShown(one, startedAt, pending)));
  const keys = new Set(waiting.map(({ key }) => key));
  const remembered = known.values().filter((one) => !keys.has(one.key) && isRemembered(one, startedAt));
  return textOf([...marked, ...remembered.map((one) => ({ ...one, waits: false }))]);
};

export const closedWaitingMail = (before: string, startedAt: string): string => textOf(parsed(before).map((one) => asClosed(one, startedAt)));

// The lines for the plan of this run. `changes` marked them.
export const waitingMailLines = (text: string, { startedAt }: Pick<Run, 'startedAt'>): ReadonlyArray<string> => {
  const mails = parsed(text);
  const told = mails.filter(({ shownIn }) => shownIn === startedAt);
  const later = mails.filter(({ shownIn, waits }) => waits && shownIn === null).length;
  const more = later === 0 ? [] : [`- **Not complete in your copy:** and ${later} more. The next plan names them.`];
  const inOrder = [...told.filter(({ isCount }) => isCount), ...told.filter(({ isCount }) => !isCount)];
  return [...inOrder.map(({ line }) => line), ...more];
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
