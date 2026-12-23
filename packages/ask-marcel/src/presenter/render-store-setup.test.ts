import { describe, expect, it } from 'bun:test';
import { renderStoreSetup, renderStoreSetupStart } from './render-store-setup.ts';

describe('printing the first sync of the store', () => {
  it('the store setup prints as one JSON document with its end, its time, its day and its sources', () => {
    const summary = { ok: true, startedAt: '2026-11-30T08:00:00.000Z', seconds: 600, since: '2026-11-01', sources: ['--mailbox'], lastLine: 'Mailbox: 120 converted.' };

    const printed = renderStoreSetup(summary);

    expect(JSON.parse(printed)).toEqual(summary);
    expect(printed.startsWith(`{${String.fromCodePoint(10)}  "ok": true,`)).toBe(true);
  });

  it('a sync started in the background prints its process, its start, its window, its sources and its record', () => {
    const started = {
      background: true as const,
      pid: 4242,
      startedAt: '2026-11-30T08:00:00.000Z',
      sinceDays: 14,
      sources: ['--mailbox'],
      marker: 'work/.auto-chef/store-sync.json',
    };

    const printed = renderStoreSetupStart(started);

    expect(JSON.parse(printed)).toEqual(started);
    expect(printed.startsWith(`{${String.fromCodePoint(10)}  "background": true,`)).toBe(true);
  });
});
