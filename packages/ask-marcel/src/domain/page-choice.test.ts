import { describe, expect, it } from 'bun:test';
import { itemOf, TODAY } from '../test-helpers/page-world.ts';
import type { Item } from './items.ts';
import { chooseByDate, withOneLess } from './page-choice.ts';

const rows = (count: number, fields: Partial<Item>, first = 1): ReadonlyArray<Item> => Array.from({ length: count }, (_, at) => itemOf(first + at, fields));
const decisionsIn = (items: ReadonlyArray<Item>): ReadonlyArray<number> => chooseByDate(items, TODAY).decide.map((row) => row.id);

describe('the rows by date', () => {
  it('decisions: today, then late with the newest first, then the next days in order, and last those with no date', () => {
    const due = [null, '2027-01-05', '2026-12-09', '2026-12-01', TODAY, '2026-12-07', null, '2026-12-09', TODAY];
    const items = due.map((day, at) => itemOf(at + 1, { kind: 'decision', due: day }));

    expect(decisionsIn(items)).toEqual([5, 9, 6, 4, 3, 8, 2, 1, 7]);
    expect(decisionsIn(items.toReversed())).toEqual([5, 9, 6, 4, 3, 8, 2, 1, 7]);
  });

  it('no item that is closed, no later action, and never a note to self: the program cannot see one', () => {
    const items = [itemOf(1, { due: TODAY, state: 'done' }), itemOf(2, { due: '2026-12-09' }), itemOf(3), itemOf(4, { kind: 'decision', state: 'dropped' })];

    expect(chooseByDate(items, TODAY)).toEqual({ now: [], decide: [], notes: [], team: [] });
  });

  it('stops at the most rows of each part', () => {
    const waiting = Array.from({ length: 9 }, (_, at) => itemOf(200 + at, { kind: 'waiting', due: TODAY, who: `P${at}` }));
    const page = chooseByDate([...rows(9, { due: TODAY }), ...rows(12, { kind: 'decision' }, 100), ...waiting], TODAY);

    expect([page.now.length, page.decide.length, page.team.length]).toEqual([7, 10, 7]);
  });

  it('with no chat, the name of the person makes the row, and items with no name stay together', () => {
    const waiting = [itemOf(1, { who: 'Ann' }), itemOf(2, { who: 'Bob' }), itemOf(3, { who: 'Ann' }), itemOf(4), itemOf(5), itemOf(6, { who: 'Ann', keys: { chat: 'c1' } })];
    const { team } = chooseByDate(
      waiting.map((item): Item => ({ ...item, kind: 'waiting', due: TODAY })),
      TODAY
    );

    expect(team).toEqual([
      { who: 'Ann', ids: [1, 3], text: 'Item 1; Item 3' },
      { who: 'Bob', ids: [2], text: 'Item 2' },
      { who: 'Not known', ids: [4, 5], text: 'Item 4; Item 5' },
      { who: 'Ann', ids: [6], text: 'Item 6' },
    ]);
  });
});

describe('a page with one row less', () => {
  const team = { who: 'Ann', ids: [9] };
  const [one, two] = [{ id: 1 }, { id: 2 }];

  it('loses the last row of its longest part, Team before Now, and Now before Decide', () => {
    expect(withOneLess({ now: [one], decide: [one, two], notes: [], team: [team] })).toEqual({ now: [one], decide: [one], notes: [], team: [team] });
    expect(withOneLess({ now: [one], decide: [two], notes: [], team: [team] })).toEqual({ now: [one], decide: [two], notes: [], team: [] });
    expect(withOneLess({ now: [one], decide: [two], notes: [], team: [] })).toEqual({ now: [], decide: [two], notes: [], team: [] });
  });

  it('is not there when no row is left', () => {
    expect(withOneLess({ now: [], decide: [], notes: [], team: [] })).toBeUndefined();
  });
});
