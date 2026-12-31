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
