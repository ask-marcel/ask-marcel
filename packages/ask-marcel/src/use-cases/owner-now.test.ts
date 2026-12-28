import { describe, expect, it } from 'bun:test';
import { createFilesFake } from '../test-helpers/files-fake.ts';
import type { OwnerNow } from './owner-now.ts';
import { ownerNow } from './owner-now.ts';

const PLACES = { memory: '.marcel/memory', store: '.marcel/store' };
const PROFILE = '## Time\n- Time zone: Asia/Singapore (Microsoft 365, 2026-12-28)\n';
const at = async (utc: string, computer: string, texts: Readonly<Record<string, string>>): Promise<OwnerNow> =>
  ownerNow(createFilesFake({ texts }), PLACES, new Date(utc), computer);

describe('the day and the hour of the owner', () => {
  it('are the same on each computer: early and late in the day of an owner in UTC+8', async () => {
    const texts = { '.marcel/memory/profile.md': PROFILE };
    const owner = { zone: 'Asia/Singapore', zoneSource: 'profile' as const };

    for (const computer of ['UTC', 'America/Los_Angeles', 'Pacific/Kiritimati']) {
      expect(await at('2026-12-27T23:30:00Z', computer, texts)).toEqual({ day: '2026-12-28', weekday: 'Monday', time: '07:30', ...owner });
      expect(await at('2026-12-28T15:30:00Z', computer, texts)).toEqual({ day: '2026-12-28', weekday: 'Monday', time: '23:30', ...owner });
    }
  });

  it('come from the store when the profile has no zone name, and last from the computer', async () => {
    const store = { '.marcel/store/.sync-settings.json': '{"timezone":"Asia/Singapore"}' };

    expect(await at('2026-12-27T23:30:00Z', 'UTC', store)).toMatchObject({ day: '2026-12-28', zoneSource: 'store' });
    expect(await at('2026-12-27T23:30:00Z', 'UTC', {})).toEqual({ day: '2026-12-27', weekday: 'Sunday', time: '23:30', zone: 'UTC', zoneSource: 'computer' });
  });
});
