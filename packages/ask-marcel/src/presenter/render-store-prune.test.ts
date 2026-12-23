import { describe, expect, it } from 'bun:test';
import { renderStorePrune } from './render-store-prune.ts';

describe('printing the size limit of the store', () => {
  it('store-prune prints one JSON document: the mode, the days, the kept folders and threads, the lines of ask-marcel-office-sync and the setting', () => {
    const summary = {
      mode: 'dry-run' as const,
      days: 30,
      keepFolders: ['Waiting'],
      keptThreads: 4,
      summary: ['Mailbox: 12 pruned, 3 kept by a rule, 4.2 MB freed', 'prune: 12 pruned, 3 kept by a rule, 4.2 MB freed'],
      setting: null,
    };

    const printed = renderStorePrune(summary);

    expect(JSON.parse(printed)).toEqual(summary);
    expect(printed.startsWith('{\n  "mode": "dry-run",')).toBe(true);
  });
});
