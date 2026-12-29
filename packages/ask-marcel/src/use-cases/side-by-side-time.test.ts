import { describe, expect, it } from 'bun:test';
import type { Plugin } from '../domain/plugin.ts';
import { pluginNameUnsafe } from '../domain/plugin.ts';
import { renderCollect } from '../presenter/render-collect.ts';
import { createClockFake } from '../test-helpers/clock-fake.ts';
import { createFilesFake } from '../test-helpers/files-fake.ts';
import { createLoggerFake } from '../test-helpers/logger-fake.ts';
import { createProcessesFake } from '../test-helpers/processes-fake.ts';
import { createStoreFake } from '../test-helpers/store-fake.ts';
import type { CollectSummary } from './collect.ts';
import { createCollect } from './collect.ts';
import { createPlan } from './plan.ts';

const NOW = '2026-12-29T08:00:00.000Z';
const [WORK, HOME, STORE] = ['work', 'work/.marcel', 'work/.marcel/store'];
const COLLECT = `${HOME}/collect-last.json`;
const script = (name: string, sideBySide?: string): Plugin => ({
  name: pluginNameUnsafe(name),
  kind: 'script',
  rules: '',
  run: `bun ${name}`,
  ...(sideBySide !== undefined && { sideBySide }),
});

const collectOf = async (plugins: ReadonlyArray<Plugin>): Promise<CollectSummary | undefined> => {
  const files = createFilesFake({ entries: { [STORE]: [{ name: 'Sites', isFolder: true, modifiedAt: NOW }] } });
  const places = { store: STORE, workspace: WORK, marker: `${HOME}/store-sync.json`, home: HOME };
  // Each look at the clock is one minute after the last one.
  const summary = await createCollect({ files, processes: createProcessesFake(), clock: createClockFake(NOW, 60), logger: createLoggerFake(), ...places })(plugins);
  return summary.ok ? summary.value : undefined;
};

const planOf = async (collect: string): Promise<string> => {
  const files = createFilesFake({ folders: { [WORK]: [] }, texts: { [COLLECT]: collect, 'work/text.json': '{}' } });
  const places = { workspace: WORK, home: HOME, store: STORE, version: '0.1.0', computerZone: 'UTC' };
  await createPlan({ files, reader: createStoreFake(), clock: createClockFake(NOW, 0), logger: createLoggerFake(), ...places })(COLLECT, 'work/text.json');
  return files.written['work/ask-marcel-plan-2026-12-28.md'] ?? '';
};
const base = { ok: true, startedAt: NOW, endedAt: NOW, storeBusy: false, agentPlugins: [] } as const;
const sources = [
  { source: 'boards', status: 'done', seconds: 300 },
  { source: 'sales', status: 'done', seconds: 840 },
] as const;

describe('the time of plugins that ran side by side', () => {
  it('is the time from the first start to the last end, not the sum of all of them', async () => {
    const summary = await collectOf([script('boards'), script('sales', 'crm')]);
    const rows = summary?.sources.slice(1) ?? [];
    // Six looks at the clock: one before the lines, two for each plugin, one after the lines.
    expect(summary?.pluginSeconds).toBe(300);
    expect(rows.map(({ source }) => source)).toEqual(['boards', 'sales']);
  });

  it('is not given when they ran one after the other: the sum is right', async () => {
    expect(await collectOf([script('boards'), script('sales')])).not.toHaveProperty('pluginSeconds');
    expect(await collectOf([])).not.toHaveProperty('pluginSeconds');
  });

  it('is the time that the plan names, with the slowest plugin', async () => {
    const plan = await planOf(renderCollect({ ...base, sources, pluginSeconds: 840 }));
    expect(plan).toContain('- The plugins took 14 minutes. The slowest: sales, 14 minutes.');
  });

  it('gives no line under 5 minutes, also when the sum is more', async () => {
    const short = sources.map((one) => ({ ...one, seconds: 200 }));
    expect(await planOf(renderCollect({ ...base, sources: short, pluginSeconds: 200 }))).not.toContain('The plugins took');
  });

  it('is the sum when the collect names no such time, or a value that is no number', async () => {
    for (const pluginSeconds of [undefined, '840', null]) {
      expect(await planOf(JSON.stringify({ ...base, sources, pluginSeconds }))).toContain('- The plugins took 19 minutes. The slowest: sales, 14 minutes.');
    }
  });
});
