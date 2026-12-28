import type { LookupBook } from '../domain/lookup-book.ts';
import { groupsAsked, isRoomsDue, nobodyOn, roomOn, roomsIn, thingsIn, unknownToGroups } from '../domain/lookup-book.ts';
import type { AddressPage } from '../domain/rooms-and-groups.ts';
import { groupArguments, MAX_GROUPS_ASKED, pageArguments, readAddressPage, ROOMS_ARGUMENTS } from '../domain/rooms-and-groups.ts';
import type { LookupDeps } from './people-lookups.ts';
import { ask, isTimeOver } from './people-lookups.ts';

// Which addresses in doubt are a meeting room or a group. Each sign is one that Microsoft 365 gives. When it gives none, the
// line stays: it can be a person whose title and manager nobody wrote down.

// `doubtful`: the addresses in doubt. `resources`: the addresses that were invited as a room. `kept`: the book of before
// the run, for the count.
export type ThingsPlan = {
  readonly doubtful: ReadonlyArray<string>;
  readonly resources: ReadonlySet<string>;
  readonly start: Date;
  readonly book: LookupBook;
  readonly kept: LookupBook;
};
// `page` is not there when today has no room or no time for the question.
type Paged = { readonly page?: AddressPage; readonly book: LookupBook };

// A company with more pages than that keeps the rest in doubt.
const MAX_PAGES = 20;

const askPage = async (deps: LookupDeps, args: ReadonlyArray<string>, { start, kept }: ThingsPlan, book: LookupBook): Promise<Paged> => {
  if (roomOn(book, deps.clock.now()) === 0 || isTimeOver(deps, start)) return { book };
  const asked = await ask(deps, args, book, kept);
  return { page: readAddressPage(asked.output), book: asked.book };
};

const withGroups = async (deps: LookupDeps, plan: ThingsPlan, book: LookupBook): Promise<LookupBook> => {
  const now = deps.clock.now();
  const addresses = unknownToGroups(book, plan.doubtful, now).slice(0, MAX_GROUPS_ASKED);
  if (addresses.length === 0) return book;
  const { page, book: after } = await askPage(deps, groupArguments(addresses), plan, book);
  if (page === undefined) return after;
  const asked = groupsAsked(after, addresses, page.kind === 'page', now);
  return page.kind === 'page' ? thingsIn(asked, addresses, new Set(page.addresses), now) : asked;
};

// Each room of a page is a room, also when the next page fails.
const withRooms = async (deps: LookupDeps, plan: ThingsPlan, before: LookupBook): Promise<LookupBook> => {
  const now = deps.clock.now();
  const rooms: string[] = [];
  let [args, book] = [ROOMS_ARGUMENTS, before];
  for (let count = 0; count < MAX_PAGES; count += 1) {
    const asked = await askPage(deps, args, plan, book);
    book = asked.book;
    if (count === 0 && asked.page === undefined) return book;
    if (asked.page?.kind !== 'page') break;
    rooms.push(...asked.page.addresses);
    if (asked.page.next === undefined) return roomsIn(book, rooms, true, now);
    args = pageArguments(asked.page.next);
  }
  return roomsIn(book, rooms, false, now);
};

export const findThings = async (deps: LookupDeps, plan: ThingsPlan): Promise<LookupBook> => {
  const now = deps.clock.now();
  // Some people invite a person as a room, to hide them from the others. So this sign counts only with the doubt.
  const book = await withGroups(deps, plan, thingsIn(plan.book, plan.doubtful, plan.resources, now));
  const nobody = nobodyOn(book, new Set(), now);
  const isOpen = plan.doubtful.some((address) => !nobody.has(address));
  return isRoomsDue(book, isOpen, now) ? withRooms(deps, plan, book) : book;
};
