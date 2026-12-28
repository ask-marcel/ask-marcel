import { describe, expect, it } from 'bun:test';
import type { OffPlugin } from '../domain/off-plugins.ts';
import { createClockFake } from '../test-helpers/clock-fake.ts';
import { createFilesFake } from '../test-helpers/files-fake.ts';
import { createLoggerFake } from '../test-helpers/logger-fake.ts';
import { createProcessesFake } from '../test-helpers/processes-fake.ts';
import { createStoreFake } from '../test-helpers/store-fake.ts';
import { createCollect } from './collect.ts';
import { createPlan } from './plan.ts';

const NOW = '2026-12-27T23:30:00.000Z';
const [WORK, HOME, STORE] = ['work', 'work/.marcel', 'work/.marcel/store'];
const OFF: OffPlugin = { name: 'boards', why: 'changed', files: ['tools/boards.ts'] };
const COLLECT = 'work/.marcel/collect-last.json';
const TEXTS = {
  [COLLECT]: JSON.stringify({ ok: true, startedAt: '2026-12-27T23:20:00.000Z', endedAt: '2026-12-27T23:25:00.000Z', storeBusy: false, sources: [], agentPlugins: [] }),
  'work/text.json': '{}',
  [`${HOME}/memory/profile.md`]: '- Time zone: Asia/Singapore\n',
};

const collectWith = async (waiting?: ReadonlyArray<OffPlugin>): Promise<unknown> => {
  const files = createFilesFake({ entries: { [STORE]: [{ name: 'Mailbox', isFolder: true, modifiedAt: NOW }] } });
  const places = { store: STORE, workspace: WORK, marker: `${HOME}/store-sync.json`, home: HOME };
  const collect = createCollect({ files, processes: createProcessesFake(), clock: createClockFake(NOW, 0), logger: createLoggerFake(), ...places, ...(waiting && { waiting }) });
  const summary = await collect([]);
  return summary.ok ? summary.value : summary.error;
};

const planWith = async (offPlugins?: () => Promise<ReadonlyArray<OffPlugin>>): Promise<string> => {
  const files = createFilesFake({ folders: { [WORK]: [] }, texts: TEXTS });
  const places = { workspace: WORK, home: HOME, store: STORE, version: '0.1.0', computerZone: 'America/Los_Angeles' };
  const plan = createPlan({ files, reader: createStoreFake(), clock: createClockFake(NOW, 0), logger: createLoggerFake(), ...places, ...(offPlugins && { offPlugins }) });
  await plan(COLLECT, 'work/text.json');
  return files.written['work/ask-marcel-plan-2026-12-28.md'] ?? '';
};

describe('a plugin that waits for the yes of the owner', () => {
  it('is named by collect, which stays ok: the store was updated', async () => {
    expect(await collectWith([OFF])).toMatchObject({ ok: true, waitingPlugins: [OFF] });
  });

  it('gives no field when no plugin waits', async () => {
    expect(await collectWith([])).not.toHaveProperty('waitingPlugins');
    expect(await collectWith()).not.toHaveProperty('waitingPlugins');
  });

  it('is a line in the header of the plan, with the words that switch it on, and the plan of a run with none has no such line', async () => {
    const plan = await planWith(async () => [OFF]);

    expect(plan.split('\n## ', 1)[0]).toContain(
      '\n- Plugin **boards** is off (changed since your yes: boards.ts). This run worked without it. To switch it on, say "Ask Marcel, switch on the plugin boards"'
    );
    expect(await planWith()).not.toContain('is off');
    expect(await planWith(async () => [])).not.toContain('is off');
  });
});
