import { describe, expect, it } from 'bun:test';
import { itemOf, meetingOf, TODAY, viewOf } from '../test-helpers/page-world.ts';
import { countsIn, LATER, pageOf, rowIds, sectionIn, textWith } from '../test-helpers/week-world.ts';
import type { FirstPage } from './first-page.ts';
import type { Item } from './items.ts';
import { chooseByDate } from './page-choice.ts';
import type { PlanView } from './plan-view.ts';
import { readerWords } from './reader-words.ts';
import { renderWeek } from './week-file.ts';

// TODAY is a Tuesday.
const [TOMORROW, NEXT_WEEK] = ['2026-12-09', '2026-12-15'];
const many = (count: number, first: number, fields: Partial<Item>): ReadonlyArray<Item> => Array.from({ length: count }, (_, at) => itemOf(first + at, fields));
const nowIn = (items: ReadonlyArray<Item>): ReadonlyArray<string> => rowIds(sectionIn(pageOf({ items }), 'Now'));
const refusalOf = (items: ReadonlyArray<Item>, firstPage: Partial<FirstPage>, more: Partial<PlanView> = {}): string => {
  const week = renderWeek(viewOf({ items, text: textWith(firstPage), ...more }), '');
  return week.ok ? 'none' : week.error.message;
};
const rowsOf = (items: ReadonlyArray<Item>): ReadonlyArray<{ readonly id: number }> => items.map(({ id }) => ({ id }));

describe('the first page by date with deadlines', () => {
  it('has the two urgent new items before 14 older ones of today', () => {
    const items = [...many(14, 1, { due: TODAY }), itemOf(19, { due: TODAY, deadline: TOMORROW }), itemOf(20, { deadline: TODAY }), ...LATER];

    expect(nowIn(items)).toEqual(['#20', '#19', '#1', '#2', '#3', '#4', '#5']);
  });

  it('then has the deadlines that passed, the newest first, and equal ones by number', () => {
    const passed = [itemOf(1, { deadline: '2026-12-01', due: NEXT_WEEK }), itemOf(2, { deadline: '2026-12-07' })];
    const items = [itemOf(9, { due: TODAY }), ...passed, itemOf(5, { deadline: TOMORROW }), itemOf(4, { deadline: TOMORROW }), ...LATER];

    expect(nowIn(items)).toEqual(['#4', '#5', '#2', '#1', '#9']);
  });

  it('has them first in Decide and in Team too', () => {
    const [decision, waiting] = [{ kind: 'decision', due: TODAY } as const, { kind: 'waiting', due: TODAY } as const];
    const people = many(8, 40, waiting).map((item) => ({ ...item, who: `P${item.id}` }));
    const items = [
      ...many(12, 1, decision),
      itemOf(30, { ...decision, due: NEXT_WEEK, deadline: TOMORROW }),
      ...people,
      itemOf(60, { kind: 'waiting', who: 'Ann', deadline: TODAY }),
    ];
    const page = chooseByDate(items, TODAY);

    expect(page.decide[0]?.id).toBe(30);
    expect(page.team[0]).toMatchObject({ who: 'Ann', ids: [60] });
  });

  it('loses other rows before these, when the page has too many words', () => {
    const meetings = Array.from({ length: 45 }, (_, at) =>
      meetingOf(`E${at}`, '2026-12-08T03:00:00Z', '2026-12-08T03:30:00Z', `Meeting ${at} on the long plan of the next year and more`)
    );
    const near = [...many(2, 300, { deadline: TOMORROW }), itemOf(310, { kind: 'waiting', who: 'Ann', deadline: TODAY })];
    const others = [...many(9, 1, { kind: 'decision', due: TODAY, title: 'A question of some words' }), ...many(6, 20, { kind: 'waiting', due: TODAY })];
    const page = pageOf({ items: [...others, ...near, ...LATER], meetings });

    expect(readerWords(page)).toBeLessThanOrEqual(700);
    expect(rowIds(page)).toEqual(expect.arrayContaining(['#300', '#301', '#310']));
    expect(rowIds(sectionIn(page, 'Decide')).length).toBeLessThan(9);
    expect(page).not.toContain('no row here');
  });
});

describe('what the page says of deadlines', () => {
  it('names those with no row, ten at most, and counts each item one time', () => {
    const items = [...many(9, 1, { deadline: TOMORROW, due: TODAY }), ...LATER];
    const page = pageOf({ items });

    expect(page).toContain('in the [annex](#annex)\n\n**Deadline by 2026-12-09, and no row here: 2** (#8, #9), in the [annex](#annex).\n\n');
    expect(rowIds(page).length + countsIn(page)).toBe(items.length);
    expect(pageOf({ items: [...many(17, 1, { deadline: TOMORROW }), ...LATER] })).toContain('here: 10** (#8, #9, #10, #11, #12, #13, #14, #15, #16, #17), in');
    expect(pageOf({ items: [...many(18, 1, { deadline: TOMORROW }), ...LATER] })).toContain('here: 11** (#8, #9, #10, #11, #12, #13, #14, #15, #16, #17 and 1 more), in');
    expect(pageOf({ items: LATER })).not.toContain('Deadline by');
  });

  it('gives the deadline of a row beside the day to do it, one time', () => {
    const items = [
      itemOf(1, { due: TODAY, deadline: TOMORROW }),
      itemOf(2, { due: TODAY, deadline: TODAY }),
      itemOf(3, { due: '2026-12-07', deadline: '2026-12-04' }),
      itemOf(4, { due: TOMORROW, deadline: TOMORROW }),
      itemOf(5, { kind: 'decision', due: TODAY, deadline: TOMORROW }),
      itemOf(6, { kind: 'waiting', who: 'Ann', due: TODAY, deadline: TOMORROW }),
      itemOf(7, { kind: 'waiting', who: 'Ann', due: '2026-12-07', deadline: TODAY }),
      ...LATER,
    ];
    const page = pageOf({ items });

    expect(page).toContain('| Item 1 (deadline 2026-12-09) |');
    expect(page).toContain('| Item 2 (deadline 2026-12-08) |');
    expect(page).toContain('| Item 3 (due 2026-12-07, late; deadline 2026-12-04, late) |');
    expect(page).toContain('| Item 4 (due 2026-12-09) |');
    expect(page).toContain('| #5 | Item 5 (deadline 2026-12-09) |');
    expect(page).toContain('(#7 due 2026-12-07, late, deadline 2026-12-08; #6 deadline 2026-12-09)');
  });
});

const lost = (count: number, ids: string): string =>
  `firstPage: ${ids} has a deadline by 2026-12-09 and no row: put ${count} of these on the page, and take out less urgent rows if it is full`;

describe('a page of the agent without a near deadline', () => {
  const near = many(2, 1, { deadline: TOMORROW });

  it('is refused with the numbers, and passes with them, in any part', () => {
    const items = [...near, ...LATER];

    expect(refusalOf(items, {})).toBe(lost(2, '#1, #2'));
    expect(refusalOf(items, { now: [{ id: 1 }] })).toBe(lost(1, '#2'));
    expect(refusalOf(items, { now: [{ id: 1 }], notes: [{ id: 2 }] })).toBe('none');
    const others = many(7, 10, {});
    expect(refusalOf([...near, ...others, ...LATER], { now: rowsOf(others) })).toBe(lost(2, '#1, #2'));
  });

  it('is refused for a decision too, which has its place in Decide', () => {
    const items = [itemOf(1, { kind: 'decision', due: NEXT_WEEK, deadline: TODAY }), ...LATER];

    expect(refusalOf(items, {})).toBe('firstPage: #1 has a deadline by 2026-12-09 and no row: put 1 of these in decide, and take out less urgent rows if it is full');
    expect(refusalOf(items, { decide: [{ id: 1, advice: 'Yes' }] })).toBe('none');
  });

  it('passes when more are near than have room: the agent chooses which, and the page names the others', () => {
    const items = [...many(9, 1, { deadline: TOMORROW }), ...LATER];
    const chosen = { now: rowsOf(items.slice(2, 9)) };

    expect(refusalOf(items, chosen)).toBe('none');
    expect(pageOf({ items, text: textWith(chosen) })).toContain('no row here: 2** (#1, #2), in');
    const six = { now: rowsOf(items.slice(3, 9)) };
    expect(refusalOf(items, six)).toContain('#1, #2, #3 has a deadline by 2026-12-09 and no row: put 1 of these');
  });

  it('passes when a day full of meetings leaves no room, and the program then makes the page', () => {
    const meetings = Array.from({ length: 80 }, (_, at) => meetingOf(`E${at}`, '2026-12-08T03:00:00Z', '2026-12-08T03:30:00Z', `Meeting ${at} on the plan of the next year`));
    const items = [...near, itemOf(3, { due: TODAY }), itemOf(4, { kind: 'decision', due: TODAY }), ...LATER];

    expect(refusalOf(items, {}, { meetings })).toBe('none');
    const week = renderWeek(viewOf({ items, meetings, text: textWith({ now: [{ id: 1 }] }) }), '');
    expect(week.ok && week.value.firstPage).toBe('by date');
    expect(week.ok && week.value.plan).toContain('no row here: 2** (#1, #2), in');
    expect(refusalOf(items, { now: [{ id: 9999 }] }, { meetings })).toBe('firstPage: #9999 is no item');
  });
});
