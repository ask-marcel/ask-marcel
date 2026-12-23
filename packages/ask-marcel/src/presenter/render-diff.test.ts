import { describe, expect, it } from 'bun:test';
import { renderDiff } from './render-diff.ts';

describe('printing the facts of the learn loop', () => {
  it('the diff summary prints as one JSON document with the snapshot, the number of facts and the facts file', () => {
    const summary = { snapshot: null, facts: 0, factsFile: 'work/.auto-chef/runs/2026-11-30T07-55-00Z/learn-facts.jsonl' };

    const printed = renderDiff(summary);

    expect(JSON.parse(printed)).toEqual(summary);
    expect(printed.startsWith('{\n  "snapshot": null,')).toBe(true);
  });
});
