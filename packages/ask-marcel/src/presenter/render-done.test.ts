import { describe, expect, it } from 'bun:test';
import { renderDone } from './render-done.ts';

describe('printing the end of a run', () => {
  it('the done summary prints as one JSON document with the new and the previous cursor and the files of the run', () => {
    const summary = {
      moved: true as const,
      cursor: '2026-11-17T08:00:00.000Z',
      previousCursor: null,
      snapshot: 'state/messages-2026-11-17T08-00-00Z.jsonl',
      collectFile: 'work/.auto-chef/runs/2026-11-17T08-00-00Z/collect.json',
      stateFile: 'work/.auto-chef/state.json',
      receiptFile: 'work/.auto-chef/runs/2026-11-17T08-00-00Z/plugins-applied.json',
    };

    const printed = renderDone(summary);

    expect(JSON.parse(printed)).toEqual(summary);
    expect(printed.startsWith('{\n  "moved": true,\n  "cursor": "2026-11-17T08:00:00.000Z",')).toBe(true);
  });
});
