import { describe, expect, it } from 'bun:test';
import { renderWriteApply } from './render-write-apply.ts';

describe('printing the summary of write apply', () => {
  it('prints as one JSON document', () => {
    const runs = [{ n: 1, title: 'Send the offer', runId: 'run-1' }];
    const notDone = [{ n: 2, title: 'Prep', state: 'stayed', reason: 'the item changed', runId: null }];
    const summary = { batch: '2026-12-17T09-15-00Z', file: 'work/writes/b.json', counts: { done: 1, stayed: 1 }, runs, notDone, notLogged: 0 };

    expect(JSON.parse(renderWriteApply(summary))).toEqual(summary);
    expect(renderWriteApply(summary).startsWith('{\n  "batch": ')).toBe(true);
  });
});
