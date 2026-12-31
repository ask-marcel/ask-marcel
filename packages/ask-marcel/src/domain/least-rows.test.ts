import { describe, expect, it } from 'bun:test';
import { itemOf, meetingOf, TODAY, viewOf } from '../test-helpers/page-world.ts';
import { LATER, pageOf, rowIds, sectionIn, textWith } from '../test-helpers/week-world.ts';
import type { FirstPage } from './first-page.ts';
import type { Item } from './items.ts';
import { leastRows } from './page-choice.ts';
import type { PlanView } from './plan-view.ts';
import { renderPlan } from './plan-view.ts';
import { readerWords } from './reader-words.ts';
import { renderWeek } from './week-file.ts';

const [TOMORROW, FAR] = ['2026-12-09', '2026-12-30'];
const weekWith = (items: ReadonlyArray<Item>, firstPage: Partial<FirstPage>, more: Partial<PlanView> = {}): string => {
  const week = renderWeek(viewOf({ items, text: textWith(firstPage), ...more }), '');
  return week.ok ? (week.value.firstPage ?? 'short') : week.error.message;
};

const meetingsOf = (count: number): PlanView['meetings'] =>
  Array.from({ length: count }, (_, at) => meetingOf(`E${at}`, '2026-12-08T03:00:00Z', '2026-12-08T03:30:00Z', `Meeting ${at} on the plan`));
const subjects = (count: number): Partial<PlanView> => ({ meetings: [meetingOf('E1', '2026-12-08T03:00:00Z', '2026-12-08T03:30:00Z', 'word '.repeat(count).trim())] });

describe('the rows that a page cannot do without', () => {
  it('are the open near deadlines of each kind, what is due today, and the late decisions', () => {
    const items = [
      itemOf(1, { due: TODAY }),
      itemOf(2, { deadline: TOMORROW }),
      itemOf(3, { due: '2026-12-01' }),
      itemOf(4, { due: TODAY, state: 'done' }),
      itemOf(5, { kind: 'decision', due: '2026-12-01' }),
      itemOf(6, { kind: 'decision', deadline: TODAY }),
      itemOf(7, { kind: 'decision', deadline: FAR, due: FAR }),
      itemOf(8, { kind: 'waiting', who: 'Ann', deadline: TOMORROW }),
      itemOf(9, { kind: 'waiting', who: 'Bob', due: TODAY }),
    ];
    const { now, decide, notes, team } = leastRows(items, TODAY);

    expect([now.map(({ id }) => id), decide.map(({ id }) => id), notes, team.map(({ ids }) => ids)]).toEqual([[2, 1], [6, 5], [], [[8]]]);
  });

  it('are not more than each part can hold', () => {
    const items = (['action', 'decision', 'waiting'] as const).flatMap((kind, part) =>
      Array.from({ length: 12 }, (_, at) => itemOf(part * 100 + at + 1, { kind, who: `P${at}`, deadline: TODAY }))
    );
    const { now, decide, team } = leastRows(items, TODAY);

    expect([now.length, decide.length, team.length]).toEqual([7, 10, 7]);
  });
});

describe('a deadline that is far', () => {
  it('changes no order and gives no row', () => {
    const items = [
      itemOf(1, { due: TODAY, deadline: '2026-12-20' }),
      itemOf(2, { due: TODAY, deadline: FAR }),
      itemOf(3, { due: FAR, deadline: FAR }),
      itemOf(4, { deadline: TOMORROW }),
      ...LATER,
    ];

    const page = pageOf({ items });

    expect(rowIds(sectionIn(page, 'Now'))).toEqual(['#4', '#1', '#2']);
  });

  it('is not said two times in a table, and an item with no day has an empty cell', () => {
    const plan = renderPlan(viewOf({ items: [itemOf(1, { due: FAR, deadline: FAR }), itemOf(2, { kind: 'decision' })] }));

    expect(plan).toContain(`| #1 | ${FAR} | Item 1 |  |`);
    expect(plan).toContain('| #2 | Item 2 |  |  |  |');
  });
});

describe('a page of the agent and the room that it has', () => {
  it('is refused without an item that is due today, as before, and not when the rows of today do not fit', () => {
    const items = [itemOf(1, { due: TODAY }), ...LATER];

    expect(weekWith(items, {})).toBe('firstPage: #1 is due today and has no row: now has room for 7 more');
    expect(weekWith(items, {}, { meetings: meetingsOf(140) })).toBe('by date');
  });

  it('names the missing decisions and the other missing items each with their own number', () => {
    const items = [itemOf(1, { deadline: TOMORROW }), itemOf(2, { deadline: TOMORROW }), itemOf(3, { kind: 'decision', deadline: TOMORROW }), ...LATER];
    const end = 'and take out less urgent rows if it is full';

    expect(weekWith(items, {})).toBe(
      `firstPage: #3 has a deadline by 2026-12-09 and no row: put 1 of these in decide, ${end}. #1, #2 has a deadline by 2026-12-09 and no row: put 2 of these on the page, ${end}`
    );
  });

  it('passes with exactly 700 words, also when the words are not in a row', () => {
    const wordsOf = (count: number): number => readerWords(pageOf({ items: LATER, text: textWith({}), ...subjects(count) }));
    const last = 701 - wordsOf(1);
    const row = { now: [{ id: LATER[0]?.id ?? 0, text: 'x' }] };

    expect(wordsOf(last)).toBe(700);
    expect(weekWith(LATER, {}, subjects(last))).toBe('chosen');
    expect(weekWith(LATER, row, subjects(last))).toStartWith('firstPage: the page has 7');
    expect(weekWith(LATER, row, subjects(last + 1))).toBe('by date');
  });
});
