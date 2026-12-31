import { expect, it } from 'bun:test';
import { isJson } from './json-fields.ts';

it('a whole text is JSON, also an empty object; a text that is cut, or none, is not', () => {
  expect(['{}', '{"nextId": 1}', '[]'].map((text) => isJson(text))).toEqual([true, true, true]);
  expect(['{"nextId": 1', '', 'x'].map((text) => isJson(text))).toEqual([false, false, false]);
});
