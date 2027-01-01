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

    expect(teamIn(page)).toEqual(['| Kim | Ask 99; Ask 23; Ask 22 | #99 (deadline 2026-12-09), #23 (due 2026-11-23, late), #22 (due 2026-11-22, late), +21 more |']);
    expect(page).toContain('Also to chase today or late: **21**, in the');
    expect(rowIds(page).length + countsIn(page)).toBe(24 + LATER.length);
  });

  it('has each near deadline in the row, and no count when none is left out', () => {
    const near = waiting(1, 5, 'Kim', { due: null, deadline: TODAY });

    const [five, three] = [pageOf({ items: [...near, ...LATER] }), pageOf({ items: [...waiting(1, 3, 'Kim'), ...LATER] })].map((page) => teamIn(page)[0]);

    expect(five).toContain('Ask 5 | #1 (deadline 2026-12-08), #2 (deadline 2026-12-08), #3 (');
    expect([five, three].join('\n')).not.toContain('more');
  });

  it('has the same short row when the agent chose it, with the text of the agent', () => {
    const ids = Array.from({ length: 24 }, (_, at) => at + 1);
    const items = [...waiting(1, 23, 'Kim'), itemOf(24, { kind: 'waiting', who: 'Kim', deadline: TOMORROW }), ...LATER];
    const page = pageOf({ items, text: textWith({ team: [{ who: 'Kim', ids, text: 'Ask for the open answers' }] }) });

    expect(teamIn(page)).toEqual(['| Kim | Ask for the open answers | #24 (deadline 2026-12-09), #1 (due 2026-11-01, late), #2 (due 2026-11-02, late), +21 more |']);
  });
});

const rowsFor = (team: NonNullable<Parameters<typeof textWith>[0]['team']>, items: ReadonlyArray<Item>): ReadonlyArray<string> =>
  teamIn(pageOf({ items: [...items, ...LATER], text: textWith({ team }) })).map((row) => /\+\d+ more/.exec(row)?.[0] ?? 'none');
const inChat = (first: number, count: number, chat: string): ReadonlyArray<Item> => waiting(first, count, 'Kim', { keys: { chat } });

describe('the count of the others of a person', () => {
  it('has also the late items that the agent did not name, but not what is for a later day', () => {
    const items = [...waiting(1, 9, 'Kim'), ...waiting(20, 2, 'Lee'), ...waiting(30, 3, 'Kim', { due: '2026-12-30' }), ...waiting(40, 1, 'Kim', { due: null, deadline: TOMORROW })];

    expect(
      rowsFor(
        [
          { who: 'kim ', ids: [1, 2, 40] },
          { who: 'Lee', ids: [20, 21] },
        ],
        items
      )
    ).toEqual(['+7 more', 'none']);
  });

  it('has each item that the program took out of the row, also one for a later day', () => {
    expect(rowsFor([{ who: 'Kim', ids: [30, 31, 32, 33, 34] }], waiting(30, 5, 'Kim', { due: '2026-12-30' }))).toEqual(['+2 more']);
  });

  it('knows the person by the items too, when the row has a short name', () => {
    expect(rowsFor([{ who: 'K.', ids: [1] }], waiting(1, 4, 'Kim'))).toEqual(['+3 more']);
  });

  it('counts an item one time: for the row of its chat, and else for the first row of the person', () => {
    const items = [...inChat(1, 2, 'a'), ...inChat(10, 4, 'b'), ...inChat(20, 2, 'c')];
    const team = [
      { who: 'Kim', chat: 'a', ids: [1] },
      { who: 'Kim', chat: 'b', ids: [10] },
    ];

    expect(rowsFor(team, items)).toEqual(['+3 more', '+3 more']);
  });

  it('knows the chat of a row by its items, when the row names none', () => {
    const items = [...inChat(1, 2, 'a'), ...inChat(10, 4, 'b')];
    const team = [
      { who: 'Kim', ids: [1] },
      { who: 'Kim B.', ids: [10] },
    ];

    expect(rowsFor(team, items)).toEqual(['+1 more', '+3 more']);
  });

  it('gives an item that was taken out to its own row, not to the first one of the person', () => {
    const items = [...waiting(1, 1, 'Kim'), ...waiting(30, 5, 'Kim', { due: '2026-12-30' })];
    const team = [
      { who: 'Kim', chat: 'a', ids: [1] },
      { who: 'Kim', chat: 'b', ids: [30, 31, 32, 33, 34] },
    ];

    expect(rowsFor(team, items)).toEqual(['none', '+2 more']);
  });
});

it('a part Team with no row says how to chase somebody, and one with a row does not', () => {
  const items = [...waiting(1, 2, 'Kim'), ...LATER];
  const noRows = pageOf({ items, text: textWith({}) });
  const how = 'To chase somebody, say the number in the chat, for example "chase #1": I write the text, and you send it.';

  expect(sectionIn(noRows, 'Team')).toBe(`Also to chase today or late: **2**, in the [annex](#annex), "Waiting on others".\n\n${how}`);
  expect(pageOf({ items })).not.toContain('To chase somebody');
  expect(pageOf({ items: LATER })).not.toContain('To chase somebody');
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

it('an item with no date says so beside one with a date', () => {
  const items = [itemOf(1, { kind: 'waiting', due: null }), itemOf(2, { kind: 'waiting', due: '2026-12-20', deadline: '2026-12-30' }), ...LATER];

  const page = pageOf({ items, text: textWith({ team: [{ who: 'Kim', ids: [1, 2], text: 'Two points' }] }) });

  expect(teamIn(page)).toEqual(['| Kim | Two points | #1 (no date), #2 (due 2026-12-20) |']);
});
