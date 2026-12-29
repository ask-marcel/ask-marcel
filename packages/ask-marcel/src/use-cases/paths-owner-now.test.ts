import { describe, expect, it } from 'bun:test';
import { createFilesFake } from '../test-helpers/files-fake.ts';
import { createToolsFake } from '../test-helpers/tools-fake.ts';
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

describe('the day and the weekday of the owner in the answer of paths', () => {
  it('come from the work folder when there is one', async () => {
    expect(await pathsWith(PROFILE)).toEqual({ day: '2026-12-28', weekday: 'Monday', time: '00:30', zone: 'Europe/Paris', zoneSource: 'profile' });
  });

  it('come from the zone of the computer with no work folder, and say so', async () => {
    expect(await pathsWith({})).toEqual({ day: '2026-12-27', weekday: 'Sunday', time: '23:30', zone: 'UTC', zoneSource: 'computer' });
  });

  it('come from the zone that the agent gives, before each other one', async () => {
    expect(await pathsWith(PROFILE, 'Asia/Shanghai')).toEqual({ day: '2026-12-28', weekday: 'Monday', time: '07:30', zone: 'Asia/Shanghai', zoneSource: 'given' });
  });
});
