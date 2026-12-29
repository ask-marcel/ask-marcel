import { describe, expect, it } from 'bun:test';
import { createFilesFake } from '../test-helpers/files-fake.ts';
import { createToolsFake } from '../test-helpers/tools-fake.ts';
import type { OwnerNow } from './owner-now.ts';
import { ownerNow } from './owner-now.ts';
import { createPaths } from './paths.ts';

const PLACES = { memory: '/work/.marcel/memory', store: '/work/.marcel/store' };
const SUNDAY_NIGHT = new Date('2026-12-27T23:30:00Z');
const PROFILE = { '/work/.marcel/memory/profile.md': '- Time zone: Europe/Paris\n' };

const pathsWith = async (texts: Readonly<Record<string, string>>, given?: string): Promise<unknown> => {
  const files = createFilesFake({ texts });
  const paths = await createPaths({ tools: createToolsFake([]), version: '1.1.0', ownerNow: async () => ownerNow(files, PLACES, SUNDAY_NIGHT, 'UTC', given) })();
  return paths.ok ? paths.value.ownerNow : undefined;
};

const weekdaysAt = async (now: string): Promise<Readonly<Record<string, string>>> => {
  const owner = async (): Promise<OwnerNow> => ownerNow(createFilesFake(), PLACES, new Date(now), 'Asia/Shanghai');
  const paths = await createPaths({ tools: createToolsFake([]), version: '1.1.0', ownerNow: owner })();
  return paths.ok ? (paths.value.weekdays ?? {}) : {};
};

describe('the day and the weekday of the owner in the answer of paths', () => {
  it('come from the work folder when there is one', async () => {
    expect(await pathsWith(PROFILE)).toEqual({ day: '2026-12-28', weekday: 'Monday', time: '00:30', zone: 'Europe/Paris', zoneSource: 'profile' });
  });

  it('come from the zone of the computer with no work folder, and say so', async () => {
    expect(await pathsWith({})).toEqual({ day: '2026-12-27', weekday: 'Sunday', time: '23:30', zone: 'UTC', zoneSource: 'computer' });
  });

  it('have the weekdays around them, from the last week to the next two weeks', async () => {
    const days = Object.entries(await weekdaysAt('2026-12-29T17:00:00Z'));

    expect(days).toHaveLength(22);
    expect([days[0], days[7], days.at(-1)]).toEqual([
      ['2026-12-23', 'Wednesday'],
      ['2026-12-30', 'Wednesday'],
      ['2027-01-13', 'Wednesday'],
    ]);
    expect(await weekdaysAt('2028-02-28T12:00:00Z')).toMatchObject({ '2028-02-29': 'Tuesday', '2028-03-01': 'Wednesday' });
  });

  it('come from the zone that the agent gives, before each other one', async () => {
    expect(await pathsWith(PROFILE, 'Asia/Shanghai')).toEqual({ day: '2026-12-28', weekday: 'Monday', time: '07:30', zone: 'Asia/Shanghai', zoneSource: 'given' });
  });
});
