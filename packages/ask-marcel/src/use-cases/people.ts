import { dayBefore } from '../domain/calendar-day.ts';
import type { MailMet } from '../domain/met-people.ts';
import { metInMails } from '../domain/met-people.ts';
import type { LookupBook } from '../domain/lookup-book.ts';
import { nobodyOn, trimmed } from '../domain/lookup-book.ts';
import type { Contacts } from '../domain/people-list.ts';
import { domainOf, peopleAfter, withFacts, withoutOldFacts } from '../domain/people-list.ts';
import { PEOPLE_COLUMNS, PEOPLE_HEAD, peopleKeysOf } from '../domain/people-table.ts';
import type { KeptRow } from '../domain/row-book.ts';
import type { Result } from '../domain/result.ts';
import { err, ok } from '../domain/result.ts';
import type { TablePlace, TableSpec } from './kept-table.ts';
import { updateTable } from './kept-table.ts';
import type { Looked, LookupDeps } from './people-lookups.ts';
import { lookUp, lookUpOwner, readLookups, writeLookups } from './people-lookups.ts';
import type { Logger } from './ports/logger.ts';
import type { StepError } from './ports/step-error.ts';

export type PeopleDeps = LookupDeps & { readonly logger: Logger; readonly storeFolder: string };

// `counted` is false when the store has no mail index: then nobody comes in and nobody leaves.
export type PeopleSummary = {
  readonly file: string;
  readonly people: number;
  readonly added: number;
  readonly left: number;
  readonly counted: boolean;
  // The look-ups in Microsoft 365, the rows that left because they are no person, and why the look-ups stopped early.
  readonly lookedUp: number;
  readonly noPerson: number;
  readonly stopped: string | null;
};

export type People = { readonly refresh: () => Promise<Result<PeopleSummary, StepError>> };

const STEP = 'people';
const COUNTED_DAYS = 90;

export const PEOPLE_TABLE: TableSpec = {
  step: STEP,
  file: 'memory/people.md',
  state: 'people-state.json',
  head: PEOPLE_HEAD,
  columns: PEOPLE_COLUMNS,
  keysOf: peopleKeysOf,
};

const NOTHING = { people: 0, added: 0, left: 0, counted: false, lookedUp: 0, noPerson: 0, stopped: null };
const summaryOf = (deps: PeopleDeps, some: Partial<PeopleSummary>): PeopleSummary => {
  const { stopped, ...counts } = { ...NOTHING, ...some };
  deps.logger.info('people.counted', { ...counts, stopped: stopped !== null });
  return { file: `${deps.home}/${PEOPLE_TABLE.file}`, ...counts, stopped };
};

const placeOf = (deps: PeopleDeps): TablePlace => ({ files: deps.files, home: deps.home, spec: PEOPLE_TABLE });

type Count = { readonly rows: ReadonlyArray<KeptRow>; readonly added: number; readonly left: number };

const countInto = async (deps: PeopleDeps, contacts: Contacts): Promise<Result<Count, StepError>> => {
  const count = { added: 0, left: 0 };
  const updated = await updateTable(placeOf(deps), (book) => {
    const after = peopleAfter(book, contacts);
    Object.assign(count, { added: after.added, left: after.left });
    return after.book;
  });
  return updated.ok ? ok({ rows: updated.value.book.rows, ...count }) : updated;
};

// The look-ups of today, and what they say, in the table. When the table cannot be written, only their count is kept.
const lookInto = async (
  deps: PeopleDeps,
  rows: ReadonlyArray<KeptRow>,
  mail: MailMet,
  { start, book }: { readonly start: Date; readonly book: LookupBook }
): Promise<Result<Looked & { readonly people: number; readonly noPerson: number }, StepError>> => {
  const companies = new Set([...mail.owners].map((address) => domainOf(address)));
  const looked = await lookUp(deps, { rows, companies, start, book });
  const now = deps.clock.now();
  const facts = { found: looked.found, nobody: nobodyOn(looked.book, mail.senders, now) };
  const before = { rows: 0 };
  const updated = await updateTable(placeOf(deps), (table) => {
    before.rows = table.rows.length;
    return withFacts(table, facts);
  });
  const { day, count } = looked.book;
  const kept = await writeLookups(deps, updated.ok ? trimmed(looked.book, updated.value.book.rows, now) : { ...book, day, count });
  if (!updated.ok) return updated;
  if (!kept.ok) return kept;
  const people = updated.value.book.rows.length;
  return ok({ ...looked, people, noPerson: before.rows - people });
};

// The store has no mail index: nobody is counted, and the list only follows the owner.
const notCounted = async (deps: PeopleDeps): Promise<Result<PeopleSummary, StepError>> => {
  const updated = await updateTable(placeOf(deps), withoutOldFacts);
  return updated.ok ? ok(summaryOf(deps, { people: updated.value.book.rows.length })) : updated;
};

const refresh = async (deps: PeopleDeps): Promise<Result<PeopleSummary, StepError>> => {
  const index = await deps.files.readText(`${deps.storeFolder}/Mailbox/_meta/messages.jsonl`);
  if (!index.ok) return index.error.kind === 'not-found' ? notCounted(deps) : err({ step: STEP, cause: index.error.kind, message: index.error.message });
  const now = deps.clock.now();
  // A table that is not sure costs no look-up.
  const ready = await updateTable(placeOf(deps), withoutOldFacts);
  if (!ready.ok) return ready;
  const [mail, owner] = [metInMails(index.value), await lookUpOwner(deps, await readLookups(deps))];
  const contacts = { ...mail, since: dayBefore(now, COUNTED_DAYS), close: owner.book.close, nobody: nobodyOn(owner.book, mail.senders, now) };
  const count = await countInto(deps, contacts);
  if (!count.ok) return count;
  // The owner's own look-up found no sign-in: the others would fail too.
  const looked = await lookInto(deps, owner.reason === null ? count.value.rows : [], mail, { start: now, book: owner.book });
  if (!looked.ok) return looked;
  const { added, left } = count.value;
  const reason = owner.reason ?? looked.value.reason;
  return ok(summaryOf(deps, { people: looked.value.people, added, left, counted: true, lookedUp: looked.value.count, noPerson: looked.value.noPerson, stopped: reason }));
};

export const createPeople = (deps: PeopleDeps): People => ({ refresh: async () => refresh(deps) });
