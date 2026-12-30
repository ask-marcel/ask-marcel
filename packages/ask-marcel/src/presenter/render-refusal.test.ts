import { expect, it } from 'bun:test';
import { renderRefusal } from './render-plugins.ts';

it('a no prints the one plugin that got it, as one JSON document', () => {
  expect(JSON.parse(renderRefusal({ name: 'orders', kind: 'script' }))).toEqual({ refused: [{ name: 'orders', kind: 'script' }] });
});
