import { expect, it } from 'bun:test';
import { itemOf, TODAY } from '../test-helpers/page-world.ts';
import { LATER, pageOf, rowIds, sectionIn, SHORT, weekOf } from '../test-helpers/week-world.ts';
import type { Item } from './items.ts';

const near = (count: number, more: Partial<Item> = {}): ReadonlyArray<Item> => Array.from({ length: count }, (_, at) => itemOf(at + 1, { deadline: '2026-12-09', ...more }));
const answerOf = (items: ReadonlyArray<Item>): unknown => weekOf({ items: [...items, ...LATER] }, SHORT);

it('the near deadlines that still have no row stand in the answer of the command', () => {
  expect(answerOf(near(12, { kind: 'decision' }))).toMatchObject({ firstPage: 'by date', deadlinesWithNoRow: [11, 12] });
  expect(answerOf(near(9))).not.toHaveProperty('deadlinesWithNoRow');
});

it('with no rows of the agent, the decisions stand by their day, and no day goes last', () => {
  const days = [null, '2026-12-20', TODAY, '2026-12-01', '2026-12-05'];
  const items = [...days.map((due, at) => itemOf(at + 1, { kind: 'decision', due })), itemOf(9, { kind: 'decision', due: '2026-12-10', deadline: TODAY }), ...LATER];
  const page = pageOf({ items });

  expect(rowIds(sectionIn(page, 'Decide'))).toEqual(['#4', '#5', '#3', '#9', '#2', '#1']);
});
