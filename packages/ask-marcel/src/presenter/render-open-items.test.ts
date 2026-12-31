import { expect, it } from 'bun:test';
import { renderOpenItems } from './render-items.ts';

const shown = (...items: ReadonlyArray<{ readonly id: number; readonly deadline?: string | null }>): unknown => JSON.parse(renderOpenItems({ file: 'items.json', items }));

it('the open items of an older version are all named, until one of them says if it has a deadline', () => {
  expect(shown({ id: 2 }, { id: 5 })).toEqual({ file: 'items.json', items: [{ id: 2 }, { id: 5 }], noDeadlineYet: [2, 5] });
  for (const deadline of ['2026-12-09', null]) expect(shown({ id: 2 }, { id: 5, deadline })).not.toHaveProperty('noDeadlineYet');
  expect(shown()).toEqual({ file: 'items.json', items: [] });
});
