import { describe, expect, it } from 'bun:test';
import { renderItems } from './render-items.ts';

describe('printing the items', () => {
  it('the changes of an operations file, and the open items, print as one JSON document each', () => {
    const changes = { file: 'work/.auto-chef/items.json', changes: [{ op: 'add', id: 1, result: 'created' }], open: 1 };
    const open = { file: 'work/.auto-chef/items.json', items: [] };

    expect(JSON.parse(renderItems(changes))).toEqual(changes);
    expect(JSON.parse(renderItems(open))).toEqual(open);
    expect(renderItems(changes).startsWith('{\n  "file": ')).toBe(true);
  });
});
