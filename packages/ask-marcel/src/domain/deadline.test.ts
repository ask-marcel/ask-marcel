import { describe, expect, it } from 'bun:test';
import { itemOf, TODAY, viewOf } from '../test-helpers/page-world.ts';
import { LATER, pageOf } from '../test-helpers/week-world.ts';
import { isNear, nearDay } from './deadline.ts';
import type { ItemKind } from './items.ts';
import { renderPlan } from './plan-view.ts';

// TODAY is a Tuesday.
const [TOMORROW, NEXT_WEEK] = ['2026-12-09', '2026-12-15'];

describe('the days on which a deadline is near', () => {
  it.each([
    ['Monday', '2026-12-07', '2026-12-08'],
    ['Thursday', '2026-12-10', '2026-12-11'],
    ['Friday', '2026-12-11', '2026-12-14'],
    ['Saturday', '2026-12-12', '2026-12-14'],
    ['Sunday', '2026-12-13', '2026-12-14'],
    ['Friday before a new year', '2027-12-31', '2028-01-03'],
  ])('on a %s, up to the next working day', (_, today, last) => {
    expect(nearDay(today)).toBe(last);
    expect(isNear(itemOf(1, { deadline: last }), today)).toBe(true);
    expect(isNear(itemOf(1, { deadline: today }), today)).toBe(true);
  });

  it('are not a day later, not a day that passed, not `due`, and not for a closed item', () => {
    const items = [{ deadline: '2026-12-10' }, { deadline: '2026-12-07' }, { due: TODAY }, { deadline: null }, { deadline: TODAY, state: 'done' as const }];

    expect(items.map((fields) => isNear(itemOf(1, fields), TODAY))).toEqual([false, false, false, false, false]);
  });
});

describe('the plan', () => {
  it('counts what is due tomorrow with no deadline', () => {
    const items = [itemOf(1, { due: TOMORROW }), itemOf(2, { kind: 'waiting', due: TOMORROW }), itemOf(3, { due: '2026-12-10' }), ...LATER];

    expect(pageOf({ items })).toContain('\nLater: **63** things to do, 2 of them due tomorrow, in the [annex](#annex).\n');
  });

  it('stands in each table of the annex, when it is not the day of the row', () => {
    const kinds: ReadonlyArray<ItemKind> = ['action', 'decision', 'waiting'];
    const items = [
      ...kinds.map((kind, at) => itemOf(at + 1, { kind, due: NEXT_WEEK, deadline: '2026-12-16' })),
      itemOf(4, { due: TODAY, deadline: '2026-12-16' }),
      itemOf(5, { due: TODAY, deadline: TODAY }),
    ];
    const plan = renderPlan(viewOf({ items }));

    expect(items.map(({ title }) => plan.includes(`${title} (deadline 2026-12-16)`))).toEqual([true, true, true, true, false]);
  });
});
