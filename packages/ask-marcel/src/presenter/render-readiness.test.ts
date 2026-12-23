import { describe, expect, it } from 'bun:test';
import { renderReadiness } from './render-readiness.ts';

describe('printing the readiness of a workspace', () => {
  it('the readiness prints as one JSON document with ready, missing tools, missing memory files and invalid plugins', () => {
    const readiness = {
      ready: false,
      setUp: true,
      storeSetUp: false,
      storeSync: null,
      store: { megabytes: 136.2, pruneDays: 30, keptSkip: ['notebook'] },
      oldWorkspace: null,
      missingTools: ['ask-marcel-office-sync'],
      tools: [
        {
          tool: 'ask-marcel-office-read',
          path: 'C:/skill/bin/ask-marcel.exe',
          place: 'package',
          version: '1.0.0 (30e518b)',
          command: ['C:/skill/bin/ask-marcel.exe', 'tool', 'ask-marcel-office-read'],
        },
      ],
      missingMemory: ['folder-rules.md'],
      invalidPlugins: [{ file: 'notes.md', reason: 'no front matter' }],
      overLimit: [{ file: 'feedback.md', size: 12_289, limit: 12_288, unit: 'bytes' }],
      noProof: ['plan-copy'],
      staleFollowUps: [{ since: '2026-09-01', row: '| 2026-09-01 | Sam Lee | Booking fix | 2026-09-10 | chat | open |' }],
      missingResearchTools: [],
    };

    const printed = renderReadiness(readiness);

    expect(JSON.parse(printed)).toEqual(readiness);
    expect(printed.startsWith('{\n  "ready": false,')).toBe(true);
  });
});
