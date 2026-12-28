import { dayBefore } from '../domain/calendar-day.ts';
import type { MailMet } from '../domain/met-people.ts';
import { metInMails } from '../domain/met-people.ts';
import { metInChats, metInMeetings } from '../domain/met-places.ts';
import type { LookupBook } from '../domain/lookup-book.ts';
import { countsOf, nobodyOn, oddOn, trimmed, withDoubt } from '../domain/lookup-book.ts';
import { sameNames } from '../domain/people-changes.ts';
import type { Contacts, Facts } from '../domain/people-list.ts';
import { domainOf, isInDoubt, peopleAfter, withFacts, withoutOldFacts } from '../domain/people-list.ts';
import { peopleKeysOf } from '../domain/people-table.ts';
import type { RowBook } from '../domain/row-book.ts';
import { EMPTY_BOOK } from '../domain/row-book.ts';
import type { Result } from '../domain/result.ts';
import { err, ok } from '../domain/result.ts';
import type { TablePlace } from './kept-table.ts';
import { updateTable } from './kept-table.ts';
import { readApart } from './people-input.ts';
import { PEOPLE_TABLE } from './people-place.ts';
import type { Looked, LookupDeps } from './people-lookups.ts';
import { lookUp, lookUpOwner, readLookups, writeLookups } from './people-lookups.ts';
import { findFirst, findGroups } from './people-things.ts';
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
  // The rows with one name and other addresses, by their numbers: perhaps one person. Not when the owner said no.
  readonly sameName: ReadonlyArray<ReadonlyArray<number>>;
};

export type People = { readonly refresh: () => Promise<Result<PeopleSummary, StepError>> };

const STEP = 'people';
const COUNTED_DAYS = 90;

const NOTHING = { sameName: [], people: 0, added: 0, left: 0, counted: false, lookedUp: 0, noPerson: 0, stopped: null };
const summaryOf = (deps: PeopleDeps, some: Partial<PeopleSummary>): PeopleSummary => {
  const { stopped, sameName, ...counts } = { ...NOTHING, ...some };
  deps.logger.info('people.counted', { ...counts, sameName: sameName.length, stopped: stopped !== null });
  return { file: `${deps.home}/${PEOPLE_TABLE.file}`, ...counts, stopped, sameName };
};

const placeOf = (deps: PeopleDeps): TablePlace => ({ files: deps.files, home: deps.home, spec: PEOPLE_TABLE });

type Count = { readonly table: RowBook; readonly added: number; readonly left: number };

const countInto = async (deps: PeopleDeps, contacts: Contacts): Promise<Result<Count, StepError>> => {
  const count = { added: 0, left: 0 };
  const updated = await updateTable(placeOf(deps), (book) => {
    const after = peopleAfter(book, contacts);
    Object.assign(count, { added: after.added, left: after.left });
    return after.book;
  });
  return updated.ok ? ok({ table: updated.value.book, ...count }) : updated;
};

type Lookable = { readonly table: RowBook; readonly mail: MailMet; readonly start: Date; readonly book: LookupBook };

const factsOf = ({ found, book }: Looked, { mail }: Lookable, now: Date): Facts => ({
  found,
  nobody: nobodyOn(book, mail.senders, now),
  unknown: oddOn(book, now),
  close: book.close,
});

const doubtfulIn = (looked: Looked, plan: Lookable, now: Date): ReadonlyArray<string> => {
  const facts = factsOf(looked, plan, now);
  return withFacts(plan.table, facts)
    .rows.filter((row) => isInDoubt(row, facts))
    .flatMap(({ cells }) => peopleKeysOf(cells));
};

// After the look-ups: which of the addresses that they did not find are a group. When the time of the run is over, the next run
// asks this first.
const withGroups = async (deps: PeopleDeps, plan: Lookable, looked: Looked): Promise<Looked> => {
  const now = deps.clock.now();
  const doubtful = doubtfulIn(looked, plan, now);
  const listed = new Set(plan.table.rows.flatMap(({ cells }) => peopleKeysOf(cells)));
  const book = withDoubt(looked.book, listed, doubtful, now);
  return { ...looked, book: await findGroups(deps, { doubtful, waiting: [], start: plan.start, book, kept: plan.book }) };
};

// The look-ups of today, and what they say, in the table. When the table cannot be written, only their count is kept.
const lookInto = async (deps: PeopleDeps, plan: Lookable): Promise<Result<Looked & { readonly list: RowBook; readonly noPerson: number }, StepError>> => {
  const { table, mail, start, book: kept } = plan;
  const companies = new Set([...mail.owners].map((address) => domainOf(address)));
  const doubtful = doubtfulIn({ found: new Map(), count: 0, reason: null, book: kept }, plan, start);
  const book = await findFirst(deps, { rows: table.rows, companies, doubtful, start, kept });
  const looked = await withGroups(deps, plan, await lookUp(deps, { rows: table.rows, companies, start, book, kept }));
  const now = deps.clock.now();
  const facts = factsOf(looked, plan, now);
  const before = { rows: 0 };
  const updated = await updateTable(placeOf(deps), (current) => {
    before.rows = current.rows.length;
    return withFacts(current, facts);
  });
  const written = await writeLookups(deps, updated.ok ? trimmed(looked.book, updated.value.book.rows, now) : { ...kept, ...countsOf(looked.book) });
  if (!updated.ok) return updated;
  if (!written.ok) return written;
  const list = updated.value.book;
  return ok({ ...looked, list, noPerson: before.rows - list.rows.length });
};

// The store has no mail index: nobody is counted, and the list only follows the owner.
const notCounted = async (deps: PeopleDeps): Promise<Result<PeopleSummary, StepError>> => {
  const updated = await updateTable(placeOf(deps), withoutOldFacts);
  return updated.ok ? ok(summaryOf(deps, { people: updated.value.book.rows.length })) : updated;
};

// The file of the people of a source. The copy can have none: an older version of the sync tool, or a source that is left out.
const peopleOf = async ({ files, storeFolder }: PeopleDeps, source: string): Promise<Result<string, StepError>> => {
  const text = await files.readText(`${storeFolder}/${source}/_meta/people.jsonl`);
  if (text.ok) return text;
  return text.error.kind === 'not-found' ? ok('') : err({ step: STEP, cause: text.error.kind, message: text.error.message });
};

// The contacts of the mails, the meetings and the chats together.
const metIn = async (deps: PeopleDeps, index: string, now: Date): Promise<Result<MailMet, StepError>> => {
  const [meetings, chats] = [await peopleOf(deps, 'Calendar'), await peopleOf(deps, 'Chats')];
  if (!meetings.ok) return meetings;
  if (!chats.ok) return chats;
  const mail = metInMails(index);
  const { owners, met } = metInMeetings(meetings.value, mail.owners, now.toISOString());
  return ok({ ...mail, owners, met: [...mail.met, ...met, ...metInChats(chats.value, owners)] });
};

const refresh = async (deps: PeopleDeps): Promise<Result<PeopleSummary, StepError>> => {
  const index = await deps.files.readText(`${deps.storeFolder}/Mailbox/_meta/messages.jsonl`);
  if (!index.ok) return index.error.kind === 'not-found' ? notCounted(deps) : err({ step: STEP, cause: index.error.kind, message: index.error.message });
  const now = deps.clock.now();
  // A table that is not sure costs no look-up.
  const ready = await updateTable(placeOf(deps), withoutOldFacts);
  if (!ready.ok) return ready;
  const all = await metIn(deps, index.value, now);
  if (!all.ok) return all;
  const [mail, owner] = [all.value, await lookUpOwner(deps, await readLookups(deps))];
  const contacts = { ...mail, since: dayBefore(now, COUNTED_DAYS), close: owner.book.close, nobody: nobodyOn(owner.book, mail.senders, now), unknown: oddOn(owner.book, now) };
  const count = await countInto(deps, contacts);
  if (!count.ok) return count;
  // The owner's own look-up found no sign-in: the others would fail too.
  const looked = await lookInto(deps, { table: owner.reason === null ? count.value.table : EMPTY_BOOK, mail, start: now, book: owner.book });
  if (!looked.ok) return looked;
  const { list, noPerson, count: lookedUp } = looked.value;
  // With a "no" of the owner that cannot be read, it asks nothing: the question can be an old one.
  const apart = await readApart(deps);
  const sameName = apart.ok ? sameNames({ book: list, apart: apart.value }) : [];
  const { added, left } = count.value;
  const stopped = owner.reason ?? looked.value.reason;
  return ok(summaryOf(deps, { people: list.rows.length, added, left, counted: true, lookedUp, noPerson, stopped, sameName }));
};

export const createPeople = (deps: PeopleDeps): People => ({ refresh: async () => refresh(deps) });
