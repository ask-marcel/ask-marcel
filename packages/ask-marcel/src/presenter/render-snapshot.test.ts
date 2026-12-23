import { describe, expect, it } from 'bun:test';
import { renderSnapshot } from './render-snapshot.ts';

describe('printing the snapshot of a run', () => {
  it('the snapshot summary prints as one JSON document with the stamp, the counts and the folder', () => {
    const summary = { stamp: '2026-11-30T07-55-00Z', drafts: 2, moves: 1, folder: 'work/.auto-chef/learn/snapshots/2026-11-30T07-55-00Z' };

    const printed = renderSnapshot(summary);

    expect(JSON.parse(printed)).toEqual(summary);
    expect(printed.startsWith('{\n  "stamp": "2026-11-30T07-55-00Z",')).toBe(true);
  });
});
