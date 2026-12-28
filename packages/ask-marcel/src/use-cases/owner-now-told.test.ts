import { describe, expect, it } from 'bun:test';
import { createClockFake } from '../test-helpers/clock-fake.ts';
import { createFilesFake } from '../test-helpers/files-fake.ts';
import { createLoggerFake } from '../test-helpers/logger-fake.ts';
import { createProcessesFake } from '../test-helpers/processes-fake.ts';
import { createToolsFake } from '../test-helpers/tools-fake.ts';
import { createCheckWorkspace } from './check-workspace.ts';

const NOW = '2026-12-27T23:30:00.000Z';
const [HOME, STORE] = ['work/.marcel', 'work/.marcel/store'];
const TEXTS = { [`${HOME}/memory/profile.md`]: '- Time zone: Asia/Singapore\n' };

describe('the day of the owner on another computer', () => {
  it('is in the answer of check, and only when the program knows the zone of the computer', async () => {
    const files = createFilesFake({ texts: TEXTS });
    const tools = createToolsFake([]);
    const places = {
      memoryFolder: `${HOME}/memory`,
      storeFolder: STORE,
      pluginsFolder: `${HOME}/plugins`,
      marker: `${HOME}/store-sync.json`,
      home: HOME,
      oldHome: 'work/.auto-chef',
    };
    const deps = { files, tools, logger: createLoggerFake(), clock: createClockFake(NOW, 0), processes: createProcessesFake(), ...places };
    const none = { plugins: [], invalid: [], research: [], rules: [], noProof: [] };

    expect(await createCheckWorkspace({ ...deps, computerZone: 'UTC' })(none)).toMatchObject({
      ok: true,
      value: { ownerNow: { day: '2026-12-28', weekday: 'Monday', time: '07:30', zone: 'Asia/Singapore', zoneSource: 'profile' } },
    });
    const without = await createCheckWorkspace(deps)(none);
    expect(without.ok && without.value).not.toHaveProperty('ownerNow');
  });
});
