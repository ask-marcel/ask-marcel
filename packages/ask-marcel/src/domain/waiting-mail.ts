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

type Row = Pick<WaitingMail, 'kind' | 'key' | 'isCount'> & { readonly fields: Readonly<Record<string, unknown>>; readonly where: string };

const nameIn = ({ fields: { subject } }: Row): string | undefined =>
  typeof subject === 'string' && subject !== '' ? `"${shownNameOf({ kind: '', source: oneLine(subject) })}"` : undefined;

const halfRead = (row: Row): string => {
  const { read, total } = row.fields;
  const name = nameIn(row);
  const what = name === undefined ? 'a conversation with no known subject' : `the conversation ${name}`;
  const why = `It is too large for one update: ${String(read)} of its ${String(total)} messages are read. Each update goes on with it, and new mail comes first. Until then, read it in Outlook.`;
  return `- **Not complete in your copy: ${what}${row.where}.** ${why}`;
};

// Automatic mails often have one subject for many conversations: one line for all of them.
const halfReadMany = (row: Row, count: number): string => {
  const why = 'They are too large for one update. Each update goes on with them, and new mail comes first. Until then, read them in Outlook.';
  return `- **Not complete in your copy: ${count} conversations ${String(nameIn(row))}${row.where}.** ${why}`;
};

const notRead = ({ fields: { count, what }, where }: Row): string => {
  const word = what === 'folders' ? 'folder' : 'conversation';
  const places = `${String(count)} ${word}${count === 1 ? '' : 's'}${where === '' ? ' of your mailbox' : where}`;
  return `- **Not in your copy yet: ${places}.** New mail in ${count === 1 ? 'it' : 'them'} can be missing here, unless a line says that I looked there live. The next update goes on.`;
};

const rowIn = (text: string): ReadonlyArray<Row> => {
  const fields = jsonFieldsOf(text);
  const { version, source_kind: kind, source, waits } = fields;
  if (version !== VERSION || !KINDS.has(kind)) return [];
  const isCount = waits === NOT_READ;
  if (!isCount && waits !== HALF_READ) return [];
  const where = kind === MAILBOX ? '' : ` of the group ${shownNameOf({ kind: String(kind), source: oneLine(String(source)) })}`;
  return [{ kind: String(kind), key: JSON.stringify([kind, source, itemKeyOf(fields)]), isCount, fields, where }];
};

const mailOf = (key: string, rows: ReadonlyArray<Row>): ReadonlyArray<WaitingMail> =>
  rows.slice(0, 1).map((row) => {
    const conversations = rows.length === 1 ? halfRead(row) : halfReadMany(row, rows.length);
    return { kind: row.kind, key, isCount: row.isCount, line: row.isCount ? notRead(row) : conversations };
  });

// One for each key, because the owner hears of a key one time.
export const waitingMailIn = (problems: string): ReadonlyArray<WaitingMail> => {
  const rows = problems.split('\n').flatMap((line) => rowIn(line));
  return [...Map.groupBy(rows, ({ key }) => key)].flatMap(([key, same]) => mailOf(key, same));
};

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

// The counts of what the update did not come to. The first page of a long plan has them too, because new mail can be missing.
export const notReadLines = (text: string, { startedAt }: Pick<Run, 'startedAt'>): ReadonlyArray<string> =>
  parsed(text)
    .filter(({ shownIn, isCount }) => isCount && shownIn === startedAt)
    .map(({ line }) => line);

// The lines for the plan of this run. `changes` marked them.
export const waitingMailLines = (text: string, { startedAt }: Pick<Run, 'startedAt'>): ReadonlyArray<string> => {
  const mails = parsed(text);
  const told = mails.filter(({ shownIn }) => shownIn === startedAt);
  const later = mails.filter(({ shownIn, waits }) => waits && shownIn === null).length;
  const more = later === 0 ? [] : [`- **Not complete in your copy:** and ${later} more. The next plan names them.`];
  return [...notReadLines(text, { startedAt }), ...told.filter(({ isCount }) => !isCount).map(({ line }) => line), ...more];
};

// Also when a plan told it before: the mail of this plan is then not complete.
export const hasWaitingMail = (text: string): boolean => parsed(text).some(({ waits }) => waits);

// The sync tool gives only the number of the folders, so the agent finds their new mail live.
const LOOK_LIVE = [
  'The update did not read all mail, so look live before the triage, as `references/folder-roles.md`, section 3, says: list all mail folders with their counts, and read the new mail that the copy does not have.',
  'Only read. Start with the folders that have new mail, and name in the plan what you did not look at.',
  '',
];

export const withWaitingMail = (digest: string, lines: ReadonlyArray<string>, hasNotRead: boolean): string => {
  if (lines.length === 0) return digest;
  const live = 'When this run needs one of these conversations, read it live with `ask-marcel-office-read`.';
  const plan = 'Do not stop this run as one with nothing new: make the plan.';
  const section = ['## Tell the owner: mail that is not complete in the copy', '', ...lines, '', ...(hasNotRead ? LOOK_LIVE : []), live, plan].join('\n');
  return digest.replace('\n\n', () => `\n\n${section}\n\n`);
};
