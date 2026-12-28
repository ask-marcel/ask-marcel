import { describe, expect, it } from 'bun:test';
import { createFilesFake } from '../test-helpers/files-fake.ts';
import { toolZoneIn } from './tool-zone.ts';

const zoneWith = async (line: string, given?: string): Promise<string | undefined> =>
  toolZoneIn(createFilesFake({ texts: { '/work/.marcel/memory/profile.md': line } }), '/work', given);

describe('the zone that a tool of the package gets for the word today', () => {
  it('is the zone of the profile in the work folder', async () => {
    expect(await zoneWith('- Time zone: Asia/Singapore (Microsoft 365, 2026-12-28)')).toBe('Asia/Singapore');
    expect(await zoneWith('- Time zone: Asia/Singapore', '')).toBe('Asia/Singapore');
  });

  it('is the zone of the store when the profile has no zone name, as in the plan', async () => {
    const store = { '/work/.marcel/store/.sync-settings.json': '{"timezone":"Asia/Singapore"}' };
    const wrong = { ...store, '/work/.marcel/memory/profile.md': '- Time zone: Singapore Standard Time' };

    expect(await toolZoneIn(createFilesFake({ texts: wrong }), '/work', undefined)).toBe('Asia/Singapore');
  });

  it('is the one that somebody gave, when there is one', async () => {
    expect(await zoneWith('- Time zone: Asia/Singapore', 'Europe/Paris')).toBe('Europe/Paris');
  });

  it('is none with no profile, or with a line that is not a zone name: the tool then takes the computer', async () => {
    expect(await toolZoneIn(createFilesFake(), '/work', undefined)).toBeUndefined();
    expect(await zoneWith('- Time zone: Singapore Standard Time')).toBeUndefined();
  });
});
