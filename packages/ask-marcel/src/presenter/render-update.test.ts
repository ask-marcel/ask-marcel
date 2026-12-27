import { expect, it } from 'bun:test';
import { renderUpdate } from './render-update.ts';

it('the answer of update is one JSON document', () => {
  const view = { installed: 'test-2', newest: null, isNewer: false, page: 'https://example.com', zip: null, steps: [], checks: 'on', checkedOn: null } as const;

  expect(JSON.parse(renderUpdate(view))).toEqual(view);
});
