import type { Result } from './result.ts';
import { err, ok } from './result.ts';
import type { Cells } from './sure-table.ts';
import { GUESS } from './people-list.ts';
import { jsonFieldsOf } from './utilities/json-fields.ts';
import { plainText } from './utilities/plain-text.ts';

// What the run found out, or what the owner said, about the persons of the list: the file of `people --input`.

// `fact`: a mail of the person shows it. `confirm`: the owner said it.
// `join`: two addresses are one person, shown by a mail from the known address, or said by the owner.
// `apart`: the owner said that they are two persons. `split`: takes an address out of a person again.
// `ignore`: the owner said that it is no person, for example a mailbox of a team.
export type PeopleOp =
  | { readonly op: 'fact'; readonly address: string; readonly message: string; readonly cells: Cells }
  | { readonly op: 'confirm'; readonly address: string; readonly cells: Cells }
  | { readonly op: 'join'; readonly address: string; readonly to: string; readonly message: string | undefined }
  | { readonly op: 'apart'; readonly address: string; readonly to: string }
  | { readonly op: 'split'; readonly address: string }
  // `isWhole`: the person with all their addresses, and not only this address.
  | { readonly op: 'ignore'; readonly address: string; readonly isWhole: boolean };

type Fields = Readonly<Record<string, unknown>>;
type Checked = Result<PeopleOp, string>;

// The longest text of each field. A mail can hold any text: a long one is no company and no role.
const FACTS = [
  ['company', 'Company', 60],
  ['role', 'Role', 40],
  ['about', 'About', 120],
] as const;
const ADDRESS = /^[^\s@<>;,|]+@[^\s@<>;,|]+$/;

const textOf = (value: unknown): string => (typeof value === 'string' ? value.trim() : '');
// Only the program says what is a guess. One letter more than the limit shows that a text is too long.
const factText = (value: unknown, longest: number): string => plainText(textOf(value).replaceAll(GUESS, ''), longest + 1);
const addressOf = (value: unknown): string => {
  const address = textOf(value).normalize('NFC').toLowerCase();
  return ADDRESS.test(address) ? address : '';
};

const cellsOf = (raw: Fields): Result<Cells, string> => {
  const given = FACTS.filter(([field]) => raw[field] !== undefined).map(([field, column, longest]) => ({ field, column, longest, text: factText(raw[field], longest) }));
  const wrong = given.find(({ text, longest }) => text === '' || text.length > longest);
  if (wrong !== undefined) return err(`${wrong.field} must be a text of at most ${wrong.longest} letters`);
  return given.length === 0 ? err('company, role or about is needed') : ok(Object.fromEntries(given.map(({ column, text }) => [column, text])));
};

const factOf = (raw: Fields, address: string): Checked => {
  const [cells, message] = [cellsOf(raw), textOf(raw['message'])];
  if (!cells.ok) return cells;
  return message === '' ? err('message must be the key of the mail that shows it') : ok({ op: 'fact', address, message, cells: cells.value });
};

const confirmOf = (raw: Fields, address: string): Checked => {
  const cells = cellsOf(raw);
  return cells.ok ? ok({ op: 'confirm', address, cells: cells.value }) : cells;
};

const twoOf = (raw: Fields, address: string): Result<string, string> => {
  const to = addressOf(raw['to']);
  return to === '' || to === address ? err('to must be the other mail address') : ok(to);
};

const joinOf = (raw: Fields, address: string): Checked => {
  const [to, message, byOwner] = [twoOf(raw, address), textOf(raw['message']), raw['owner'] === true];
  if (!to.ok) return to;
  const isByMail = message !== '';
  if (byOwner === isByMail) return err('a join needs message (the key of the mail that shows it), or owner: true, not the two');
  return ok({ op: 'join', address, to: to.value, message: byOwner ? undefined : message });
};

const apartOf = (raw: Fields, address: string): Checked => {
  const to = twoOf(raw, address);
  return to.ok ? ok({ op: 'apart', address, to: to.value }) : to;
};

const OPERATIONS: ReadonlyMap<unknown, (raw: Fields, address: string) => Checked> = new Map([
  ['fact', factOf],
  ['confirm', confirmOf],
  ['join', joinOf],
  ['apart', apartOf],
  ['split', (_raw: Fields, address: string): Checked => ok({ op: 'split', address })],
  ['ignore', (raw: Fields, address: string): Checked => ok({ op: 'ignore', address, isWhole: raw['person'] === true })],
]);

const operationOf = (raw: Fields): Checked => {
  const read = OPERATIONS.get(raw['op']);
  if (read === undefined) return err('op must be fact, confirm, join, apart, split or ignore');
  const address = addressOf(raw['address']);
  return address === '' ? err('address must be one mail address') : read(raw, address);
};

// All the operations, or the first one that is not in order: then nothing is changed.
export const parsePeopleOps = (text: string): Result<ReadonlyArray<PeopleOp>, string> => {
  const { operations } = jsonFieldsOf(text);
  if (!Array.isArray(operations) || operations.length === 0) return err('the file must be {"operations": [...]} with one operation or more');
  const read = operations.map((raw) => operationOf(new Object(raw) as Fields));
  const problem = read.find((one) => !one.ok);
  if (problem !== undefined && !problem.ok) return err(`operation ${read.indexOf(problem) + 1}: ${problem.error}`);
  return ok(read.flatMap((one) => (one.ok ? one.value : [])));
};
