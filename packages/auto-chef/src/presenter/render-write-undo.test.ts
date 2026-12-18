import { describe, expect, it } from 'bun:test';
import { renderWriteUndo } from './render-write-undo.ts';

describe('printing the summary of write undo', () => {
  it('prints as one JSON document', () => {
    const items = [{ after: { messageId: 'AAMk-9' }, status: 'undone', reason: null, now: { messageId: 'AAMk-20' } }];
    const lines = [{ n: 3, title: 'A thread', kind: 'move', state: 'undone', reason: null, runId: 'run-3', complete: true, items }];
    const noUndo = [{ n: 1, title: 'Send the offer', kind: 'task', state: 'unknown', reason: 'timed out', before: [null], changes: [] }];
    const summary = { batch: '2026-12-17T09-15-00Z', file: 'work/writes/b.json', applied: true, lines, noUndo, notLogged: 0 };

    expect(JSON.parse(renderWriteUndo(summary))).toEqual(summary);
    expect(renderWriteUndo(summary).startsWith('{\n  "batch": ')).toBe(true);
  });
});
