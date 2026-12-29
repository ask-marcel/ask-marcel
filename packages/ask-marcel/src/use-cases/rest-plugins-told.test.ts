import { describe, expect, it } from 'bun:test';
import type { Plugin } from '../domain/plugin.ts';
import { pluginNameUnsafe } from '../domain/plugin.ts';
import { renderCollect } from '../presenter/render-collect.ts';
import { createClockFake } from '../test-helpers/clock-fake.ts';
import { createFilesFake } from '../test-helpers/files-fake.ts';
import { createLoggerFake } from '../test-helpers/logger-fake.ts';
import { createProcessesFake } from '../test-helpers/processes-fake.ts';
import { createStoreFake } from '../test-helpers/store-fake.ts';
import { createCollect } from './collect.ts';
import { createPlan } from './plan.ts';

const NOW = '2026-12-29T02:00:00.000Z';
const [WORK, HOME, STORE] = ['work', 'work/.marcel', 'work/.marcel/store'];
const COLLECT = `${HOME}/collect-last.json`;
const sales: Plugin = { name: pluginNameUnsafe('sales'), kind: 'script', rules: '', run: 'bun sales.ts', everyHours: 6 };
const TIMES = JSON.stringify({ version: 1, plugins: [{ name: 'sales', at: '2026-12-29T00:00:00.000Z', good: '2026-12-29T00:00:00.000Z', result: 'done' }] });

const collectText = async (): Promise<string> => {
  const files = createFilesFake({ entries: { [STORE]: [{ name: 'Mailbox', isFolder: true, modifiedAt: NOW }] }, texts: { [`${HOME}/plugin-times.json`]: TIMES } });
  const places = { store: STORE, workspace: WORK, marker: `${HOME}/store-sync.json`, home: HOME };
  const summary = await createCollect({ files, processes: createProcessesFake(), clock: createClockFake(NOW, 0), logger: createLoggerFake(), ...places })([sales]);
  return summary.ok ? renderCollect(summary.value) : '';
};

const planOf = async (collect: string): Promise<string> => {
  const texts = { [COLLECT]: collect, 'work/text.json': '{}', [`${HOME}/memory/profile.md`]: '- Time zone: Asia/Singapore\n' };
  const files = createFilesFake({ folders: { [WORK]: [] }, texts });
  const places = { workspace: WORK, home: HOME, store: STORE, version: '0.1.0', computerZone: 'UTC' };
  await createPlan({ files, reader: createStoreFake(), clock: createClockFake(NOW, 0), logger: createLoggerFake(), ...places })(COLLECT, 'work/text.json');
  return files.written['work/ask-marcel-plan-2026-12-28.md'] ?? '';
};

describe('the plan of a run in which a plugin rested', () => {
  it('names the plugin and the time of its data under the sources, in the zone of the owner', async () => {
    const plan = await planOf(await collectText());
    const lines = plan.split('\n');
    const at = lines.findIndex((line) => line.startsWith('- Sources: '));
    expect(lines.slice(at, at + 2)).toEqual(['- Sources: ask-marcel-office-sync done', '- Not asked again: **sales** (data as of 08:00, next after 14:00)']);
  });

  it('has no such line for a collect with no such plugin, and leaves out an entry that is damaged', async () => {
    const none = { ok: true, startedAt: NOW, endedAt: NOW, storeBusy: false, sources: [], agentPlugins: [] };
    const damaged = [null, { name: 'sales' }, { name: 'sales', dataOf: 'x', next: NOW, isStopped: false }, { name: 'sales', dataOf: null, next: 'x', isStopped: false }];
    for (const restingPlugins of [undefined, 'sales', damaged]) {
      const plan = await planOf(JSON.stringify({ ...none, restingPlugins }));
      expect(plan).toContain('- Sources: none');
      expect(plan).not.toContain('Not asked again');
    }
  });
});
