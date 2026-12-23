import { describe, expect, it } from 'bun:test';
import { createFilesFake } from '../test-helpers/files-fake.ts';
import { storeZone } from './store-zone.ts';

const [HOME, STORE] = ['work/.marcel', 'work/.marcel/store'];
const SETTINGS = `${STORE}/.sync-settings.json`;
const NOW = new Date('2026-12-23T08:00:00.000Z');
const WAITS = 'the store does not say yet which zone it keeps, so America/New_York of the profile waits for a later update';
const CHANGED = 'the zone of the store changes from UTC to America/New_York: notes that are there already can keep the day of the old zone';

describe('the reason that the store keeps its zone', () => {
  it('goes when the store gets the zone, and is a new one when it is true again', async () => {
    const files = createFilesFake({
      texts: { [`${HOME}/memory/profile.md`]: '- Time zone: America/New_York\n', [SETTINGS]: '{}' },
      entries: { [STORE]: [{ name: 'Mailbox', isFolder: true, modifiedAt: '2026-12-23T00:00:00.000Z' }] },
    });
    const look = async (): Promise<object> => {
      const zone = await storeZone({ files, home: HOME, store: STORE }, NOW);
      return zone.said;
    };
    expect(await look()).toEqual({ zoneKept: WAITS });
    expect(files.written[`${HOME}/zone-news.json`]).toContain(WAITS);

    await files.writeText(SETTINGS, JSON.stringify({ timezone: 'UTC' }));
    expect(await look()).toEqual({ zoneChanged: CHANGED });
    expect(files.written[`${HOME}/zone-news.json`]).not.toContain(WAITS);

    await files.writeText(SETTINGS, '{}');
    expect(await look()).toEqual({ zoneKept: WAITS });
  });
});
