import { describe, expect, it } from 'bun:test';
import { renderWritePlan } from './render-write-plan.ts';

describe('printing the summary of write plan', () => {
  it('prints as one JSON document', () => {
    const refused = [{ n: 1, title: 'Send the offer', reason: 'no list' }];
    const summary = { batch: '2026-12-17T09-15-00Z', file: 'work/writes/b.json', table: 'work/write-batch.md', planned: 4, refused };

    expect(JSON.parse(renderWritePlan(summary))).toEqual(summary);
    expect(renderWritePlan(summary).startsWith('{\n  "batch": ')).toBe(true);
  });
});
