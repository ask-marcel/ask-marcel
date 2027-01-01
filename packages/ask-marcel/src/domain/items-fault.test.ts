import { expect, it } from 'bun:test';
import { itemsFaultOf } from './items.ts';

it('a cut file is named as damaged, a whole one with a wrong value by that value, and a good one has no fault', () => {
  expect(itemsFaultOf('{"nextId":')).toBe('the file is damaged or cut');
  expect(itemsFaultOf('{"nextId":"4","items":[]}')).toBe('nextId must be a whole number');
  expect(itemsFaultOf('{"nextId":4,"items":[]}')).toBeUndefined();
});
