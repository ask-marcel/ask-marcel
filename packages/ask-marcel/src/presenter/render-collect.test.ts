import { describe, expect, it } from 'bun:test';
import { renderCollect } from './render-collect.ts';

describe('printing the result of a collect', () => {
  it('the collect summary prints as one JSON document with each source and the agent plugins', () => {
    const summary = {
      ok: true,
      startedAt: '2026-11-17T08:00:00.000Z',
      endedAt: '2026-11-17T08:01:00.000Z',
      storeBusy: false,
      sources: [
        { source: 'ask-marcel-office-sync', status: 'done' as const, seconds: 41 },
        { source: 'tickets', status: 'failed' as const, seconds: 3, reason: 'exit code 2: cannot reach the database' },
      ],
      agentPlugins: ['transcripts'],
    };

    const printed = renderCollect(summary);

    expect(JSON.parse(printed)).toEqual(summary);
    expect(printed.startsWith('{\n  "ok": true,')).toBe(true);
  });
});
