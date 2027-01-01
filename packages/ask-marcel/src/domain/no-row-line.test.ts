import { expect, it } from 'bun:test';
import { itemOf } from '../test-helpers/page-world.ts';
import { LATER, pageOf } from '../test-helpers/week-world.ts';

it('the line with the near deadlines that have no row stands right under the count, before the first part', () => {
  const decisions = Array.from({ length: 12 }, (_, at) => itemOf(at + 1, { kind: 'decision', deadline: '2026-12-09' }));

  expect(
    pageOf({ items: [...decisions, ...LATER] })
      .split('\n')
      .slice(2, 7)
  ).toEqual([
    'Updated **10:00** · **72 open items**: 10 here, all 72 in the [annex](#annex)',
    '',
    '**Deadline by 2026-12-09, and no row here: 2** (#11, #12), in the [annex](#annex).',
    '',
    '## Now',
  ]);
});
