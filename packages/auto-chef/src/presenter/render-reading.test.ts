import { describe, expect, it } from 'bun:test';
import { renderReading, renderReadingCheck } from './render-reading.ts';

describe('printing the reading of a run', () => {
  it('reading prints one JSON document with the counts and the pack files', () => {
    const summary = {
      stamp: '2026-12-18T07-00-00Z',
      baseline: false,
      folder: 'work/.auto-chef/runs/2026-12-18T07-00-00Z/reading',
      items: 30,
      toRead: 20,
      skipped: 5,
      resaves: 3,
      carried: 2,
      overCap: 0,
      lostPruned: 0,
      packs: ['work/.auto-chef/runs/2026-12-18T07-00-00Z/reading/pack-01.md'],
    };

    expect(JSON.parse(renderReading(summary))).toEqual(summary);
    expect(renderReading(summary).endsWith('}')).toBe(true);
  });

  it('reading-check prints one JSON document with the counts, the retry packs and the verdicts file', () => {
    const summary = {
      folder: 'work/.auto-chef/runs/2026-12-18T07-00-00Z/reading',
      toRead: 20,
      read: 18,
      notRead: 2,
      attachmentsToRead: 1,
      retryPacks: ['work/.auto-chef/runs/2026-12-18T07-00-00Z/reading/pack-r01.md'],
      verdictsFile: 'work/.auto-chef/runs/2026-12-18T07-00-00Z/reading/verdicts.md',
    };

    expect(JSON.parse(renderReadingCheck(summary))).toEqual(summary);
  });
});
