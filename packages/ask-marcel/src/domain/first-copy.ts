import { plainReason } from './plain-reason.ts';
import { oneLine } from './synced-source.ts';
import { jsonFieldsOf } from './utilities/json-fields.ts';

// `<store>/.chosen-sources.json` of ask-marcel-office-sync (its `docs/chosen-sources-file.md`): the sources that the owner asked for and that
// are not in the store yet. Each update goes on with them. The program only reads this file.
export const CHOSEN_FILE = '.chosen-sources.json';

// A source of the first copy, or a part of it (`name` has the part in brackets, as the sync tool says it). `reason`: the
// raw text of the last refusal, or '' when no update came to it.
export type Awaited = { readonly kind: string; readonly name: string; readonly reason: string };

// `missing`: not in the store yet. `refused`: Microsoft refused the access on three days. The sync tool still asks, but
// nobody waits for it.
export type FirstCopy = { readonly missing: ReadonlyArray<Awaited>; readonly refused: ReadonlyArray<Awaited> };

export const COMPLETE: FirstCopy = { missing: [], refused: [] };

const LASTING_DAYS = 3;
const AT_STEP = /^failed at [^:]+: /;
const NOT_REACHED = /^not in the copy yet/;
const NEXT = 'Ask Marcel did not come to it yet. It goes on by itself.';

const fieldsOf = (value: unknown): Readonly<Record<string, unknown>> => new Object(value) as Record<string, unknown>;
const listOf = (value: unknown): ReadonlyArray<unknown> => (Array.isArray(value) ? value : []);
const textOf = (value: unknown): string => (typeof value === 'string' ? oneLine(value) : '');

const isRefused = (fields: Readonly<Record<string, unknown>>): boolean => listOf(fields['refused']).length >= LASTING_DAYS;

type Judged = { readonly source: Awaited; readonly isRefused: boolean };

// One entry: the source itself, or each part of it that is missing (`parts` of a team or a site, `of` of a list).
const judgedIn = (value: unknown): ReadonlyArray<Judged> => {
  const fields = fieldsOf(value);
  const [kind, name] = [textOf(fields['kind']), textOf(fields['name'])];
  if (kind === '' || name === '') return [];
  const parts = [...listOf(fields['parts']), ...listOf(fields['of'])].map((part) => fieldsOf(part)).filter((part) => textOf(part['name']) !== '');
  // A list of the groups or the sites (`of`) with nothing in it misses nothing.
  if (Array.isArray(fields['of']) && parts.length === 0) return [];
  if (parts.length === 0) return [{ source: { kind, name, reason: textOf(fields['reason']) }, isRefused: isRefused(fields) }];
  return parts.map((part) => ({ source: { kind, name: `${name} (${textOf(part['name'])})`, reason: textOf(part['reason']) }, isRefused: isRefused(part) }));
};

// Undefined for a text that is not this file.
export const parseFirstCopy = (text: string): FirstCopy | undefined => {
  const { sources, asked } = jsonFieldsOf(text);
  if (!Array.isArray(sources)) return undefined;
  const judged = [...sources, ...listOf(asked)].flatMap((value: unknown) => judgedIn(value));
  return { missing: judged.flatMap((one) => (one.isRefused ? [] : [one.source])), refused: judged.flatMap((one) => (one.isRefused ? [one.source] : [])) };
};

// Why a source is not there, in words for the owner.
export const whyMissing = ({ reason }: Awaited): string => {
  const cause = reason.replace(AT_STEP, '');
  return cause === '' || NOT_REACHED.test(cause) ? NEXT : plainReason(cause);
};

// The source flags of `store-setup`, with the folder that a copy of them makes in the store and the words for the owner. A
// flag that names one source (`--team Operations`) is not here: the name of its folder is not sure.
type Asked = { readonly flag: string; readonly isAll?: true; readonly folder: string; readonly kind: string; readonly name: string };
const all = (flag: string, folder: string, kind: string, name: string): Asked => ({ flag, isAll: true, folder, kind, name });
const ASKED: ReadonlyArray<Asked> = [
  { flag: '--mailbox', folder: 'Mailbox', kind: 'mailbox', name: 'Mailbox' },
  { flag: '--calendar', folder: 'Calendar', kind: 'calendar', name: 'Calendar' },
  all('--todo-lists', 'To Do', 'todo', 'every To Do list'),
  { flag: '--people', folder: 'People', kind: 'people', name: 'People' },
  all('--chats', 'Chats', 'chats', 'Chats'),
  all('--teams', 'Teams', 'team', 'every team'),
  all('--groups', 'Group inboxes', 'group', 'every group inbox'),
  { flag: '--onedrive', folder: 'OneDrive', kind: 'library', name: 'OneDrive' },
  all('--sites', 'SharePoint sites', 'site', 'every SharePoint site'),
  all('--notebooks', 'OneNote', 'notebook', 'every notebook'),
  all('--plans', 'Planner', 'plan', 'every plan'),
];
// What the first start of the skill always asks for.
const FIRST_FLAGS: ReadonlySet<string> = new Set(['--mailbox', '--calendar', '--todo-lists', '--people', '--chats']);

// The sources that `store-setup` asked an older sync tool for and that have no folder. That tool stopped at the first
// refusal and kept no list. `isFirst`: the record is the one of the first set-up. A later one replaced it, and then the
// first set-up asked for its five sources.
export const holesOf = (asked: ReadonlyArray<string>, isFirst: boolean, folders: ReadonlySet<string>): ReadonlyArray<Asked> =>
  ASKED.filter(({ flag, folder }) => (asked.includes(flag) || (!isFirst && FIRST_FLAGS.has(flag))) && !folders.has(folder));

export const asAwaited = ({ kind, name }: Asked): Awaited => ({ kind, name, reason: '' });
export const flagsOf = (holes: ReadonlyArray<Asked>): ReadonlyArray<string> => holes.flatMap(({ flag, isAll }) => (isAll === true ? [flag, 'all'] : flag));
