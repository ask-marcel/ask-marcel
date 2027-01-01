import { describe, expect, it } from 'bun:test';
import { itemOf, meetingOf, NO_TEXT, TODAY } from '../test-helpers/page-world.ts';
import { countsIn, LATER, pageOf, rowIds, sectionIn, textWith } from '../test-helpers/week-world.ts';
import type { Item } from './items.ts';
import { readerWords } from './reader-words.ts';

const TOMORROW = '2026-12-09';
const LONG = 'the numbers of the offer for Northwind with the new prices and the day of the delivery';
const dayOf = (at: number): string => `2026-11-${String(at + 1).padStart(2, '0')}`;
const waiting = (first: number, count: number, who: string, fields: Partial<Item> = {}): ReadonlyArray<Item> =>
  Array.from({ length: count }, (_, at) => itemOf(first + at, { kind: 'waiting', who, title: `Ask ${first + at}`, due: dayOf(at), ...fields }));
const teamIn = (page: string): ReadonlyArray<string> =>
  sectionIn(page, 'Team')
    .split('\n')
    .filter((line) => line.startsWith('| ') && !line.startsWith('| Who'));

describe('a person with many items', () => {
  it('has a row with three of them, the near deadline first, and the count of the others', () => {
    const page = pageOf({ items: [...waiting(1, 23, 'Kim'), itemOf(99, { kind: 'waiting', who: 'Kim', title: 'Ask 99', deadline: TOMORROW }), ...LATER] });

    expect(teamIn(page)).toEqual(['| Kim | Ask 99; Ask 23; Ask 22 (#99 deadline 2026-12-09; #23 due 2026-11-23, late; #22 due 2026-11-22, late), +21 more | #99 #23 #22 |']);
    expect(page).toContain('Also to chase today or late: **21**, in the');
    expect(rowIds(page).length + countsIn(page)).toBe(24 + LATER.length);
  });

  it('has each near deadline in the row, and no count when none is left out', () => {
    const near = waiting(1, 5, 'Kim', { due: null, deadline: TODAY });

    const [five, three] = [pageOf({ items: [...near, ...LATER] }), pageOf({ items: [...waiting(1, 3, 'Kim'), ...LATER] })].map((page) => teamIn(page)[0]);

    expect(five).toEndWith('| #1 #2 #3 #4 #5 |');
    expect([five, three].join('\n')).not.toContain('more');
  });

  it('has the same short row when the agent chose it, with the text of the agent', () => {
    const ids = Array.from({ length: 24 }, (_, at) => at + 1);
    const items = [...waiting(1, 23, 'Kim'), itemOf(24, { kind: 'waiting', who: 'Kim', deadline: TOMORROW }), ...LATER];
    const page = pageOf({ items, text: textWith({ team: [{ who: 'Kim', ids, text: 'Ask for the open answers' }] }) });

    expect(teamIn(page)).toEqual(['| Kim | Ask for the open answers (#24 deadline 2026-12-09; #1 due 2026-11-01, late; #2 due 2026-11-02, late), +21 more | #24 #1 #2 |']);
  });
});

describe('the near deadlines of a page that is full', () => {
  const near = Array.from({ length: 7 }, (_, at) => itemOf(at + 1, { title: LONG, due: '2026-12-07', deadline: TOMORROW }));
  const decisions = Array.from({ length: 8 }, (_, at) => itemOf(at + 20, { kind: 'decision', title: LONG, due: '2026-12-07' }));
  const facts = { text: { ...NO_TEXT, needToKnow: Array.from({ length: 3 }, () => 'word '.repeat(40).trim()) } };

  it('all have a row beside two people with many items, and decisions still have some', () => {
    const team = [
      ...waiting(100, 24, 'Kim', { title: LONG }),
      ...waiting(200, 20, 'Lee', { title: LONG }),
      ...['Kim', 'Lee'].map((who, at) => itemOf(300 + at, { kind: 'waiting', who, deadline: TODAY })),
    ];
    const page = pageOf({ items: [...near, ...decisions, ...team, ...LATER], ...facts });

    expect(readerWords(page)).toBeLessThanOrEqual(700);
    expect(page).not.toContain('no row here');
    expect(rowIds(sectionIn(page, 'Decide')).length).toBeGreaterThan(3);
  });

  it('get short texts before one of them loses its row', () => {
    const people = Array.from({ length: 7 }, (_, at) => itemOf(at + 400, { kind: 'waiting', who: `Person ${at}`, title: LONG, due: '2026-12-07', deadline: TODAY }));
    const asked = decisions.map((item) => ({ ...item, deadline: TOMORROW }));
    const items = [...near, ...asked, ...people, ...LATER];
    const meetings = Array.from({ length: 8 }, (_, at) => meetingOf(`E${at}`, '2026-12-08T03:00:00Z', '2026-12-08T03:30:00Z', `Meeting ${at} on the plan`));
    const page = pageOf({ items, meetings, ...facts });

    expect(readerWords(page)).toBeLessThanOrEqual(700);
    expect(page).toContain('| #1 | the numbers of the offer for Northwind with the new… (due');
    expect(page).not.toContain('no row here');
    expect(pageOf({ items, ...facts })).toContain('and the day of the delivery (due');
  });
});
