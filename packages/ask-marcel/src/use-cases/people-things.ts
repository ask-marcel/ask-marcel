import type { Counted, LookupBook } from '../domain/lookup-book.ts';
import { dueInGroups, dueLookups, groupsAsked, isRoomsDue, leftOn, nobodyOn, roomsIn, thingsIn } from '../domain/lookup-book.ts';
import type { AddressPage } from '../domain/rooms-and-groups.ts';
import { groupArguments, MAX_GROUPS_ASKED, pageArguments, readAddressPage, ROOMS_ARGUMENTS } from '../domain/rooms-and-groups.ts';
import type { LookupDeps, LookupPlan } from './people-lookups.ts';
import { ask, isNoSignIn, isTimeOver } from './people-lookups.ts';

// Which addresses are a meeting room or a group. Each sign is one that Microsoft 365 gives. When it gives none, the line
// stays: it can be a person whose title and manager nobody wrote down.

// `doubtful`: the addresses in doubt. `waiting`: those for which the look-ups of today have no place. `kept`: the book of before
// the run, for the count.
export type GroupsPlan = {
  readonly doubtful: ReadonlyArray<string>;
  readonly waiting: ReadonlyArray<string>;
  readonly start: Date;
  readonly book: LookupBook;
  readonly kept: LookupBook;
};
type Asking = Pick<GroupsPlan, 'start' | 'kept'>;
// `page` is not there when today has no place or no time for the question, or with no sign-in.
type Paged = { readonly page?: AddressPage; readonly book: LookupBook };

const askPage = async (deps: LookupDeps, args: ReadonlyArray<string>, kind: Counted, { start, kept }: Asking, book: LookupBook): Promise<Paged> => {
  // The day of now, as `ask` counts it: a run can go over midnight.
  const now = deps.clock.now();
  if (leftOn(book, kind, now) === 0 || isTimeOver(now, start)) return { book };
  const asked = await ask(deps, args, book, kept, kind);
  return isNoSignIn(asked.answer) ? { book: asked.book } : { page: readAddressPage(asked.output ?? ''), book: asked.book };
};

// The questions end at the first one that fails: the next run goes on with the other addresses.
export const findGroups = async (deps: LookupDeps, { doubtful, waiting, book: before, ...plan }: GroupsPlan): Promise<LookupBook> => {
  const now = plan.start;
  const due = dueInGroups(before, doubtful, waiting, now);
  let book = before;
  for (let at = 0; at < due.length; at += MAX_GROUPS_ASKED) {
    const addresses = due.slice(at, at + MAX_GROUPS_ASKED);
    const { page, book: after } = await askPage(deps, groupArguments(addresses), 'groupsCount', plan, book);
    if (page === undefined) return after;
    book = groupsAsked(after, addresses, page.kind === 'page', now);
    if (page.kind === 'failed') return book;
    book = thingsIn(book, addresses, new Set(page.addresses), now);
  }
  return book;
};

// Each room of a page is a room, also when the next page fails. The pages end with the places of the day: a company with more
// rooms keeps the rest in doubt.
const withRooms = async (deps: LookupDeps, plan: Asking, before: LookupBook): Promise<LookupBook> => {
  const now = plan.start;
  const rooms: string[] = [];
  let asked = await askPage(deps, ROOMS_ARGUMENTS, 'roomsCount', plan, before);
  if (asked.page === undefined) return asked.book;
  while (asked.page?.kind === 'page') {
    rooms.push(...asked.page.addresses);
    if (asked.page.next === undefined) return roomsIn(asked.book, rooms, true, now);
    asked = await askPage(deps, pageArguments(asked.page.next), 'roomsCount', plan, asked.book);
  }
  return roomsIn(asked.book, rooms, false, now);
};

// Before the persons: the rooms, then the groups. So a room leaves at the first run, also when its look-up is days away.
export const findFirst = async (deps: LookupDeps, { doubtful, rows, companies, start, kept }: Omit<LookupPlan, 'book'> & Pick<GroupsPlan, 'doubtful'>): Promise<LookupBook> => {
  if (rows.length === 0) return kept;
  const newOnes = (book: LookupBook): ReadonlyArray<string> => dueLookups(rows, companies, book, start).filter((address) => book.looked[address] === undefined);
  const nobody = nobodyOn(kept, new Set(), start);
  const isOpen = newOnes(kept).length > 0 || doubtful.some((address) => !nobody.has(address));
  const book = isRoomsDue(kept, isOpen, start) ? await withRooms(deps, { start, kept }, kept) : kept;
  return findGroups(deps, { doubtful, waiting: newOnes(book).slice(leftOn(book, 'count', start)), start, book, kept });
};
