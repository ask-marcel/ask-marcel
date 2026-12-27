import { companyProof } from './company-proof.ts';
import type { PeopleOp } from './people-ops.ts';
import { GUESS, sureOf, withoutOldFacts } from './people-list.ts';
import { addressesIn } from './people-table.ts';
import type { Result } from './result.ts';
import { err, ok } from './result.ts';
import type { KeptRow, RowBook } from './row-book.ts';
import { fillRow, hasOwn, isOwn, newRow, ownRow } from './row-book.ts';
import type { Cells } from './sure-table.ts';

// The operations of `people --input` on the list. Each one is done or refused with its reason: nothing is half done.

// A mail of the store: who sent it, on which day, and its own text with no quoted part.
export type MailProof = { readonly from: string; readonly day: string; readonly text: string };
export type Mails = ReadonlyMap<string, MailProof>;
// Two addresses of which the owner said: these are two persons.
export type Pair = readonly [string, string];
export type PeopleState = { readonly book: RowBook; readonly apart: ReadonlyArray<Pair> };
export type Refused = { readonly at: number; readonly why: string };
export type PeopleApplied = PeopleState & { readonly refused: ReadonlyArray<Refused> };

type Step = Result<PeopleState, string>;

const DIRECTORY = 'Microsoft 365';

const rowOf = ({ rows }: RowBook, address: string): KeptRow | undefined => rows.find((row) => addressesIn(row.cells).includes(address));
const isPair = ([one, other]: Pair, address: string, to: string): boolean => (one === address && other === to) || (one === to && other === address);
const withRow = ({ book, apart }: PeopleState, before: KeptRow, ...after: ReadonlyArray<KeptRow>): PeopleState => ({
  apart,
  book: { ...book, rows: book.rows.flatMap((row) => (row === before ? after : [row])) },
});
const NOT_THERE = 'the address is not on the list';
const OWN_ADDRESSES = 'the owner wrote the addresses of this person: only the owner changes them, in the file';

// What the mail shows of each fact. A role is a guess until the owner says it.
const shown = (cells: Cells, address: string, mail: MailProof): Result<Cells, string> => {
  const { Company: company, Role: role, ...others } = cells;
  const proof = company === undefined ? 'sure' : companyProof(company, address, mail.text);
  if (proof === 'none') return err('neither the mail nor the address names this company');
  return ok({
    ...others,
    ...(company !== undefined && { Company: proof === 'sure' ? company : `${company} ${GUESS}` }),
    ...(role !== undefined && { Role: `${role} ${GUESS}` }),
  });
};

// The mail that an operation names, when the copy has it.
const mailOf = (mails: Mails, message: string): Result<MailProof, string> => {
  const mail = mails.get(message);
  return mail === undefined ? err('the copy has no such mail') : ok(mail);
};

// A new guess never takes the place of a sure company.
const isWeaker = (row: KeptRow, column: string, text: string): boolean => {
  const known = row.cells[column] ?? '';
  return column === 'Company' && text.endsWith(GUESS) && known !== '' && !known.endsWith(GUESS);
};

const addFact = (state: PeopleState, { address, message, cells }: Extract<PeopleOp, { op: 'fact' }>, mails: Mails): Step => {
  const [row, mail] = [rowOf(state.book, address), mailOf(mails, message)];
  if (row === undefined) return err(NOT_THERE);
  if (!mail.ok) return mail;
  if (mail.value.from !== address) return err('the mail is not from this address');
  const facts = shown(cells, address, mail.value);
  if (!facts.ok) return facts;
  const better = Object.fromEntries(Object.entries(facts.value).filter(([column, text]) => !isWeaker(row, column, text)));
  const source = row.cells['Source'] === DIRECTORY ? DIRECTORY : `mail ${mail.value.day}`;
  const filled = fillRow(row, { ...better, Source: source });
  return ok(withRow(state, row, { ...sureOf(filled), sources: [...new Set([...(row.sources ?? []), address])] }));
};

const confirm = (state: PeopleState, { address, cells }: Extract<PeopleOp, { op: 'confirm' }>): Step => {
  const row = rowOf(state.book, address);
  if (row === undefined) return err(NOT_THERE);
  const own = Object.keys(cells).find((column) => isOwn(row, column) && row.cells[column] !== cells[column]);
  if (own !== undefined) return err(`the owner wrote ${own} in the file: only the owner changes it there`);
  const said = ownRow(row, cells);
  return ok(withRow(state, row, sureOf(said)));
};

const newestDay = (rows: ReadonlyArray<KeptRow>): string | undefined =>
  rows
    .flatMap(({ last }) => last ?? [])
    .toSorted((one, other) => one.localeCompare(other))
    .at(-1);

const sourcesOf = (...rows: ReadonlyArray<KeptRow>): ReadonlyArray<string> => [...new Set(rows.flatMap(({ sources = [] }) => sources))];

// One row of two: the facts of `goes` only where `stays` has none.
const oneRow = (stays: KeptRow, goes: KeptRow): KeptRow => {
  const missing = Object.entries(goes.cells).filter(([column, text]) => text !== '' && (stays.cells[column] ?? '') === '');
  const addresses = [...addressesIn(stays.cells), ...addressesIn(goes.cells)].join('; ');
  const last = newestDay([stays, goes]);
  const keys = [...new Set([...stays.keys, ...goes.keys, ...addressesIn(goes.cells)])];
  const filled = fillRow(stays, { ...Object.fromEntries(missing), Addresses: addresses });
  return { ...sureOf(filled), keys, sources: sourcesOf(stays, goes), ...(last !== undefined && { last }) };
};

const joinRows = (state: PeopleState, address: string, known: KeptRow): Step => {
  const other = rowOf(state.book, address) ?? newRow({ Addresses: address });
  const [stays, goes] = hasOwn(other) && !hasOwn(known) ? [other, known] : [known, other];
  if (hasOwn(goes)) return err('the owner wrote in the two lines: only the owner joins them, in the file');
  if (isOwn(stays, 'Addresses')) return err(OWN_ADDRESSES);
  const { book, apart } = withRow(state, stays, oneRow(stays, goes));
  return ok({ book: { ...book, rows: book.rows.filter((row) => row !== goes) }, apart });
};

const joinProblem = ({ apart }: PeopleState, op: Extract<PeopleOp, { op: 'join' }>, known: KeptRow, mails: Mails): string | undefined => {
  if (op.message === undefined) return undefined;
  if (apart.some((pair) => isPair(pair, op.address, op.to))) return 'the owner said that these are two persons';
  const mail = mailOf(mails, op.message);
  if (!mail.ok) return mail.error;
  if (!addressesIn(known.cells).includes(mail.value.from)) return 'the mail is not from a known address of this person. A new address is no proof of itself: ask the owner';
  const words = mail.value.text.toLowerCase().split(/[\s<>()[\],;:"'|*]+/);
  return words.some((word) => word.replace(/\.$/, '') === op.address) ? undefined : 'the own text of the mail does not name the second address';
};

const join = (state: PeopleState, op: Extract<PeopleOp, { op: 'join' }>, mails: Mails): Step => {
  const known = rowOf(state.book, op.to);
  if (known === undefined) return err(`${NOT_THERE}: to`);
  if (addressesIn(known.cells).includes(op.address)) return ok(state);
  const problem = joinProblem(state, op, known, mails);
  if (problem !== undefined) return err(problem);
  return joinRows({ ...state, apart: state.apart.filter((pair) => !isPair(pair, op.address, op.to)) }, op.address, known);
};

const split = (state: PeopleState, address: string): Step => {
  const row = rowOf(state.book, address);
  const rest = row === undefined ? [] : addressesIn(row.cells).filter((one) => one !== address);
  if (row === undefined) return err(NOT_THERE);
  if (rest.length === 0) return err('this person has only one address');
  if (isOwn(row, 'Addresses')) return err(OWN_ADDRESSES);
  const left = { ...fillRow(row, { Addresses: rest.join('; ') }), keys: row.keys.filter((key) => key !== address) };
  const out = { ...newRow({ Name: row.cells['Name'] ?? '', Addresses: address, Source: 'mail', Sure: 'yes' }), ...(row.last !== undefined && { last: row.last }) };
  // A fact that came with the address that goes is not sure any more.
  const { book, apart } = withRow(state, row, left, out);
  return ok({ book: withoutOldFacts(book), apart: [...apart, ...rest.map((one): Pair => [address, one])] });
};

const apply = (state: PeopleState, op: PeopleOp, mails: Mails): Step => {
  if (op.op === 'fact') return addFact(state, op, mails);
  if (op.op === 'confirm') return confirm(state, op);
  if (op.op === 'join') return join(state, op, mails);
  if (op.op === 'split') return split(state, op.address);
  const row = rowOf(state.book, op.address);
  if (row !== undefined && row === rowOf(state.book, op.to)) return err('they are one person in the list: use split');
  return ok(state.apart.some((pair) => isPair(pair, op.address, op.to)) ? state : { ...state, apart: [...state.apart, [op.address, op.to]] });
};

export const applyPeopleOps = (start: PeopleState, ops: ReadonlyArray<PeopleOp>, mails: Mails): PeopleApplied => {
  let state = { ...start, book: withoutOldFacts(start.book) };
  const refused: Refused[] = [];
  for (const [at, op] of ops.entries()) {
    const step = apply(state, op, mails);
    if (step.ok) state = step.value;
    else refused.push({ at: at + 1, why: step.error });
  }
  return { ...state, refused };
};

const nameOf = ({ cells }: KeptRow): string => (cells['Name'] ?? '').normalize('NFC').toLowerCase();

// The persons with one name and different addresses, by their numbers: perhaps one person. Not when the owner said no.
export const sameNames = ({ book, apart }: PeopleState): ReadonlyArray<ReadonlyArray<number>> => {
  const isApart = (one: KeptRow, other: KeptRow): boolean =>
    addressesIn(one.cells).some((address) => addressesIn(other.cells).some((to) => apart.some((pair) => isPair(pair, address, to))));
  return book.rows.flatMap((row, at) =>
    book.rows
      .slice(at + 1)
      .filter((other) => nameOf(row) !== '' && nameOf(row) === nameOf(other) && !isApart(row, other))
      .map((other) => [row.nr, other.nr])
  );
};
