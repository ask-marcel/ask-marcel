import { describe, expect, it } from 'bun:test';
import { itemOf, meetingOf, TODAY, viewOf } from '../test-helpers/page-world.ts';
import { LATER, textWith } from '../test-helpers/week-world.ts';
import { isNear } from './deadline.ts';
import type { FirstPage } from './first-page.ts';
import type { Item, ItemKind } from './items.ts';
import { leastRows, withOneLess } from './page-choice.ts';
import type { PlanView } from './plan-view.ts';
import { renderWeek } from './week-file.ts';

const TOMORROW = '2026-12-09';
const refusalOf = (items: ReadonlyArray<Item>, firstPage: Partial<FirstPage>, more: Partial<PlanView> = {}): string => {
  const week = renderWeek(viewOf({ items, text: textWith(firstPage), ...more }), '');
  return week.ok ? 'none' : week.error.message;
};

const oneRowEach = (page: FirstPage): FirstPage => ({
  ...page,
  team: [...Map.groupBy(page.team, ({ who }) => who)].map(([who, rows]) => ({ who, ids: rows.flatMap(({ ids }) => ids), text: 'Chase' })),
});

// Each world: some near deadlines, some items of today, and a day with more and more meetings. The rows that the program asks for are
// given back as the choice of the agent. One such page must always pass, so a run can never be refused for ever.
describe('a refusal that names deadlines', () => {
  const KINDS: ReadonlyArray<ItemKind> = ['action', 'decision', 'waiting', 'task'];
  const worldOf = (size: number, count: number): Partial<PlanView> => ({
    items: [
      ...Array.from({ length: size }, (_, at) =>
        itemOf(at + 1, {
          kind: KINDS[at % 4] ?? 'action',
          who: `P${at % 9}`,
          title: `Topic ${at} with some more words. Check before the send: attachment not read`,
          due: at % 3 === 0 ? TODAY : '2026-12-03',
          deadline: at % 5 === 4 ? null : ([TODAY, TOMORROW, '2026-12-01'][at % 3] ?? null),
        })
      ),
      ...LATER,
    ],
    meetings: Array.from({ length: count }, (_, at) => meetingOf(`E${at}`, '2026-12-08T03:00:00Z', '2026-12-08T03:30:00Z', `Meeting ${at} on the plan of the next year`)),
  });

  // The agent takes rows out as the program does: the near deadlines last.
  const allCuts = (page: FirstPage, items: ReadonlyArray<Item>): ReadonlyArray<FirstPage> => {
    const near = new Set(items.filter((item) => isNear(item, TODAY)).map(({ id }) => id));
    const less = withOneLess(page, (id) => near.has(id));
    return less === undefined ? [page] : [page, ...allCuts(less, items)];
  };

  it.each([
    [1, 0],
    [20, 0],
    [9, 50],
    [20, 50],
    [9, 70],
  ])('can always be answered, with %p items and %p meetings', (size, count) => {
    const { items = [], meetings = [] } = worldOf(size, count);
    const tries = allCuts(oneRowEach(leastRows(items, TODAY)), items);

    expect(tries.some((page) => refusalOf(items, page, { meetings }) === 'none')).toBe(true);
  });
});

// An agent that does only what the message says: it puts the first numbers in the part, and takes out the last rows when the part is
// full. It knows no more of the items.
const LIMIT = { now: 7, decide: 10, team: 7 };
type Named = { readonly ids: ReadonlyArray<number>; readonly part: keyof typeof LIMIT };
const NAMED = /((?:#\d+(?:, )?)+) has a deadline by \S+ and no row: put (\d+) of these in (now|decide|team)/g;
const namedIn = (message: string): ReadonlyArray<Named> =>
  Array.from(message.matchAll(NAMED), ([, names = '', count = '', part = '']) => ({
    ids: names
      .split(', ')
      .slice(0, Number(count))
      .map((name) => Number(name.slice(1))),
    part: part as Named['part'],
  }));
const withNamed = (page: FirstPage, { ids, part }: Named): FirstPage => {
  const people = ids.map((id) => ({ who: `P${id}`, ids: [id] }));
  if (part === 'team') return { ...page, team: [...people, ...page.team].slice(0, LIMIT.team) };
  const rows = ids.map((id) => ({ id, ...(part === 'decide' && { advice: 'Yes' }) }));
  return { ...page, [part]: [...rows, ...page[part]].slice(0, LIMIT[part]) };
};
const refusalsOf = (items: ReadonlyArray<Item>, first: FirstPage): number => {
  let page = first;
  for (let refusals = 0; refusals < 4; refusals += 1) {
    const message = refusalOf(items, page);
    if (message === 'none') return refusals;
    for (const named of namedIn(message)) page = withNamed(page, named);
  }
  return 4;
};
const nearOnes = (count: number, first: number, kind: ItemKind): ReadonlyArray<Item> =>
  Array.from({ length: count }, (_, at) => itemOf(first + at, { kind, who: `P${first + at}`, deadline: TOMORROW }));
const nowOf = (ids: ReadonlyArray<number>): FirstPage => ({ now: ids.map((id) => ({ id })), decide: [], notes: [], team: [] });

describe('an agent that takes the first numbers of the refusal', () => {
  it('is told the part that has room, when Now is full of deadlines and one waiting item has no row', () => {
    const items = [...nearOnes(9, 1, 'action'), ...nearOnes(1, 10, 'waiting'), ...LATER];
    const page = nowOf([1, 2, 3, 4, 5, 6, 7]);

    expect(refusalOf(items, page)).toBe('firstPage: #10 has a deadline by 2026-12-09 and no row: put 1 of these in team, and take out less urgent rows if it is full');
    expect(refusalsOf(items, page)).toBe(1);
  });

  it.each([
    [9, 0, 1],
    [1, 12, 0],
    [9, 12, 9],
    [3, 2, 8],
  ])('has a page that passes after one refusal: %p actions, %p decisions, %p waiting', (actions, decisions, waiting) => {
    const items = [...nearOnes(actions, 1, 'action'), ...nearOnes(decisions, 100, 'decision'), ...nearOnes(waiting, 200, 'waiting'), ...LATER];
    const others = LATER.slice(0, 7).map(({ id }) => id);

    expect(refusalsOf(items, nowOf([]))).toBe(1);
    expect(refusalsOf(items, nowOf(others))).toBe(1);
  });

  it('can put an action in Team, or a waiting item in Now: it counts as shown', () => {
    const items = [...nearOnes(1, 1, 'action'), ...nearOnes(1, 2, 'waiting'), ...LATER];

    expect(refusalOf(items, { ...nowOf([2]), team: [{ who: 'P1', ids: [1] }] })).toBe('none');
  });
});
