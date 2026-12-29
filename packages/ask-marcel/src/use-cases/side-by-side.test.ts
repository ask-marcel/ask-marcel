import { describe, expect, it } from 'bun:test';
import type { Plugin } from '../domain/plugin.ts';
import { pluginNameUnsafe } from '../domain/plugin.ts';
import { parsePluginTimes } from '../domain/plugin-times.ts';
import type { Result } from '../domain/result.ts';
import { err, ok } from '../domain/result.ts';
import { createFilesFake } from '../test-helpers/files-fake.ts';
import type { FilesFake } from '../test-helpers/files-fake.ts';
import { createLoggerFake } from '../test-helpers/logger-fake.ts';
import { createProcessesFake } from '../test-helpers/processes-fake.ts';
import type { CollectSummary } from './collect.ts';
import { createCollect } from './collect.ts';
import type { Clock } from './ports/clock.ts';
import type { ProcessError, ProcessRun } from './ports/processes.ts';

const [WORK, HOME, STORE] = ['work', 'work/.marcel', 'work/.marcel/store'];
const NOW = '2026-12-29T08:00:00.000Z';
const script = (name: string, sideBySide?: string, everyHours?: number): Plugin => ({
  name: pluginNameUnsafe(name),
  kind: 'script',
  rules: '',
  run: `bun ${name}`,
  ...(sideBySide !== undefined && { sideBySide }),
  ...(everyHours !== undefined && { everyHours }),
});
type Ended = Result<ProcessRun, ProcessError>;
const GOOD: Ended = ok({ exitCode: 0, output: '' });
type Seen = { readonly log: ReadonlyArray<string>; readonly most: number; readonly summary: Partial<CollectSummary>; readonly files: FilesFake };

// One collect whose plugins take `turns` turns of the event loop each, and end as `ends` says. `log`: each start and end, in order.
const collectOf = async (plugins: ReadonlyArray<Plugin>, turns: Readonly<Record<string, number>> = {}, ends: Readonly<Record<string, Ended>> = {}): Promise<Seen> => {
  const log: string[] = [];
  const running = new Set<string>();
  let [most, time] = [0, Date.parse(NOW)];
  const files = createFilesFake({ entries: { [STORE]: [{ name: 'Sites', isFolder: true, modifiedAt: NOW }] } });
  // The first save of the times takes the longest: a slow disk.
  let saves = 0;
  const writeText: FilesFake['writeText'] = async (path, text) => {
    if (path.endsWith('plugin-times.json')) saves += 1;
    if (saves === 1) await Bun.sleep(5);
    return files.writeText(path, text);
  };
  const run = async ([program = '', name = '']: ReadonlyArray<string>): Promise<Ended> => {
    if (program !== 'bun') return GOOD;
    log.push(`${name} starts`);
    running.add(name);
    most = Math.max(most, running.size);
    for (let turn = 0; turn < (turns[name] ?? 1); turn += 1) await Bun.sleep(0);
    time += 1000;
    running.delete(name);
    log.push(`${name} ends`);
    return ends[name] ?? GOOD;
  };
  const clock: Clock = { now: () => new Date(time) };
  const places = { store: STORE, workspace: WORK, marker: `${HOME}/store-sync.json`, home: HOME };
  const summary = await createCollect({ files: { ...files, writeText }, processes: { ...createProcessesFake(), run }, clock, logger: createLoggerFake(), ...places })(plugins);
  return { log, most, files, summary: summary.ok ? summary.value : {} };
};
const rowsOf = ({ sources = [] }: Partial<CollectSummary>): ReadonlyArray<string> => sources.slice(1).map(({ source, status }) => `${source} ${status}`);

describe('plugins side by side', () => {
  it('runs the plugins with no word one after the other, as before', async () => {
    const { log, most } = await collectOf([script('a'), script('b'), script('c')]);
    expect(most).toBe(1);
    expect(log).toEqual(['a starts', 'a ends', 'b starts', 'b ends', 'c starts', 'c ends']);
  });

  it('runs one slow plugin with a word beside all the others', async () => {
    const { log, most } = await collectOf([script('a'), script('b'), script('slow', 'crm')], { slow: 50 });
    expect(most).toBe(2);
    expect(log).toEqual(['a starts', 'slow starts', 'a ends', 'b starts', 'b ends', 'slow ends']);
  });

  it('never runs two plugins with one word together, and keeps their order', async () => {
    const { log } = await collectOf([script('a', 'crm'), script('b', 'web'), script('c', 'crm')], { a: 20, b: 60 });
    expect(log.indexOf('a ends')).toBeLessThan(log.indexOf('c starts'));
    expect(log.indexOf('c starts')).toBeLessThan(log.indexOf('b ends'));
  });

  it('runs three at the same time and no more, and each of them runs', async () => {
    const names = ['a', 'b', 'c', 'd', 'e', 'f', 'g'];
    const { most, summary } = await collectOf(names.map((name) => script(name, name)));
    expect(most).toBe(3);
    expect(rowsOf(summary)).toEqual(names.map((name) => `${name} done`));
  });

  it('gives the rows in the order of the plugins, and one that fails or is stopped does not touch the others', async () => {
    const plugins = [script('a', 'one'), script('b'), script('c', 'two'), script('d')];
    const { summary } = await collectOf(plugins, { a: 50 }, { b: ok({ exitCode: 4, output: 'no network' }), c: err({ kind: 'timed-out', message: 'stopped after 900 seconds' }) });
    expect(rowsOf(summary)).toEqual(['a done', 'b failed', 'c failed', 'd done']);
    expect(summary.sources?.slice(2, 4)).toMatchObject([{ reason: 'exit code 4: no network' }, { reason: 'stopped after 900 seconds' }]);
    expect(summary.ok).toBe(true);
  });

  it('ends only after the last plugin, so that a file which any of them wrote is before the cursor of the next run', async () => {
    const { summary } = await collectOf([script('a', 'one'), script('b', 'two'), script('c')], { a: 50 });
    expect(summary.endedAt).toBe('2026-12-29T08:00:03.000Z');
  });

  it('keeps the last run of each of them when they end at the same moment and the disk is slow', async () => {
    const { files } = await collectOf([script('a', 'one', 6), script('b', 'two', 6), script('c', 'three', 6)]);
    expect(parsePluginTimes(files.written[`${HOME}/plugin-times.json`] ?? '').map(({ name }) => name)).toEqual(['a', 'b', 'c']);
  });
});
