import { describe, expect, it } from 'bun:test';
import type { OffPlugin } from '../domain/off-plugins.ts';
import type { Plugin } from '../domain/plugin.ts';
import { pluginNameUnsafe } from '../domain/plugin.ts';
import { parsePluginTimes } from '../domain/plugin-times.ts';
import type { Result } from '../domain/result.ts';
import { err, ok } from '../domain/result.ts';
import { createClockFake } from '../test-helpers/clock-fake.ts';
import type { FilesFake, FilesFakeSeed } from '../test-helpers/files-fake.ts';
import { createFilesFake } from '../test-helpers/files-fake.ts';
import { createLoggerFake } from '../test-helpers/logger-fake.ts';
import { createProcessesFake } from '../test-helpers/processes-fake.ts';
import type { CollectSummary } from './collect.ts';
import { createCollect } from './collect.ts';
import type { ProcessError, ProcessRun } from './ports/processes.ts';

const [WORK, HOME, STORE] = ['work', 'work/.marcel', 'work/.marcel/store'];
const TIMES = `${HOME}/plugin-times.json`;
const script = (name: string, everyHours?: number): Plugin => ({
  name: pluginNameUnsafe(name),
  kind: 'script',
  rules: '',
  run: `bun ${name}.ts`,
  ...(everyHours && { everyHours }),
});
const [sales, boards] = [script('sales', 6), script('boards')];
const STOPPED: Result<ProcessRun, ProcessError> = err({ kind: 'timed-out', message: 'stopped after 900 seconds' });
const FAILED: Result<ProcessRun, ProcessError> = ok({ exitCode: 1, output: 'no network' });

const storeWith = (seed: FilesFakeSeed = {}): FilesFake =>
  createFilesFake({ entries: { [STORE]: [{ name: 'Sites', isFolder: true, modifiedAt: '2026-12-29T08:00:00.000Z' }] }, ...seed });

type Run = {
  readonly files: FilesFake;
  readonly time: string;
  readonly plugins?: ReadonlyArray<Plugin>;
  readonly end?: Result<ProcessRun, ProcessError>;
  readonly isComplete?: boolean;
  readonly waiting?: ReadonlyArray<OffPlugin>;
};
type Ran = { readonly started: ReadonlyArray<string>; readonly summary: Partial<CollectSummary>; readonly warned: ReadonlyArray<unknown> };

// One collect at this time of the day. `end`: how the sales plugin ends.
const collectAt = async ({ files, time, plugins = [sales, boards], end, isComplete, waiting }: Run): Promise<Ran> => {
  const processes = createProcessesFake(end === undefined ? {} : { 'bun sales.ts': end });
  const logger = createLoggerFake();
  const places = { store: STORE, workspace: WORK, marker: `${HOME}/store-sync.json`, home: HOME };
  const clock = createClockFake(`2026-12-29T${time}:00.000Z`, 0);
  const summary = await createCollect({ files, processes, clock, logger, ...places, ...(isComplete === true && { isComplete }), ...(waiting && { waiting }) })(plugins);
  const started = processes.started.map(({ command }) => command.join(' ')).filter((line) => line.startsWith('bun '));
  return { started, summary: summary.ok ? summary.value : {}, warned: logger.calls.filter(({ event }) => event === 'plugin-times.unsaved').map(({ meta }) => meta) };
};
const startedAt = async (run: Run): Promise<ReadonlyArray<string>> => {
  const { started } = await collectAt(run);
  return started;
};
const yesTo = (name: string, time: string): object => ({ name, at: `2026-12-29T${time}:00.000Z`, files: [{ path: `.marcel/plugins/${name}.md`, hash: 'a' }] });
const [BOTH, ONE] = [['bun sales.ts', 'bun boards.ts'], ['bun boards.ts']];

describe('a collect with a plugin that rests', () => {
  it('starts it in the first run, not in the next ones, and again after its hours', async () => {
    const files = storeWith();
    expect(await startedAt({ files, time: '08:00' })).toEqual(BOTH);
    expect(await startedAt({ files, time: '10:00' })).toEqual(ONE);
    expect(await startedAt({ files, time: '12:00' })).toEqual(ONE);
    expect(await startedAt({ files, time: '14:00' })).toEqual(BOTH);
    expect(await startedAt({ files, time: '16:00' })).toEqual(ONE);
  });

  it('names it with the time of its data, and not as a source: it did not fail and it did not run', async () => {
    const files = storeWith();
    const first = await collectAt({ files, time: '08:00' });
    expect(first.summary).not.toHaveProperty('restingPlugins');
    const { summary } = await collectAt({ files, time: '10:00' });
    expect(summary.restingPlugins).toEqual([{ name: 'sales', dataOf: '2026-12-29T08:00:00.000Z', next: '2026-12-29T14:00:00.000Z', isStopped: false }]);
    expect(summary.sources?.map(({ source }) => source)).toEqual(['ask-marcel-office-sync', 'boards']);
    expect(summary.ok).toBe(true);
  });

  it('starts it again in the next run after a failure', async () => {
    const files = storeWith();
    await collectAt({ files, time: '08:00', end: FAILED });
    expect(await startedAt({ files, time: '10:00' })).toEqual(BOTH);
  });

  it('starts it again when its program did not start: only a stop at the time limit lets it rest', async () => {
    const files = storeWith();
    await collectAt({ files, time: '08:00', end: err({ kind: 'not-started', message: 'no such program' }) });
    expect(await startedAt({ files, time: '10:00' })).toEqual(BOTH);
  });

  it('keeps the time of its last good run through a failure', async () => {
    const files = storeWith();
    await collectAt({ files, time: '02:00' });
    await collectAt({ files, time: '08:00', end: FAILED });
    expect(parsePluginTimes(files.written[TIMES] ?? '')).toMatchObject([{ name: 'sales', good: '2026-12-29T02:00:00.000Z', result: 'failed' }]);
  });

  it('lets it rest after a stop at its time limit, and keeps the time of its last good run', async () => {
    const files = storeWith();
    await collectAt({ files, time: '02:00' });
    const { summary } = await collectAt({ files, time: '08:00', end: STOPPED });
    expect(summary.sources).toContainEqual({ source: 'sales', status: 'failed', seconds: 0, reason: 'stopped after 900 seconds' });
    const later = await collectAt({ files, time: '10:00' });
    expect(later.started).toEqual(ONE);
    expect(later.summary.restingPlugins).toMatchObject([{ dataOf: '2026-12-29T02:00:00.000Z', isStopped: true }]);
  });

  it('starts each plugin when the owner wants all of it updated, and counts the hours from then', async () => {
    const files = storeWith();
    await collectAt({ files, time: '08:00' });
    const { started, summary } = await collectAt({ files, time: '10:00', isComplete: true });
    expect(started).toEqual(BOTH);
    expect(summary).not.toHaveProperty('restingPlugins');
    expect(await startedAt({ files, time: '15:00' })).toEqual(ONE);
  });

  it('starts it after a new yes of the owner: the plugin changed', async () => {
    const yes = { version: 1, plugins: [{ name: 'sales', at: '2026-12-29T09:00:00.000Z', files: [{ path: '.marcel/plugins/sales.md', hash: 'a' }] }] };
    const files = storeWith({ texts: { [`${HOME}/plugins-approved.json`]: JSON.stringify(yes) } });
    await collectAt({ files, time: '08:00' });
    expect(await startedAt({ files, time: '10:00' })).toEqual(BOTH);
    expect(await startedAt({ files, time: '12:00' })).toEqual(ONE);
  });

  it('rests on after a new yes to another plugin', async () => {
    const yes = { version: 1, plugins: [yesTo('boards', '09:00'), yesTo('sales', '07:00')] };
    const files = storeWith({ texts: { [`${HOME}/plugins-approved.json`]: JSON.stringify(yes) } });
    await collectAt({ files, time: '08:00' });
    expect(await startedAt({ files, time: '10:00' })).toEqual(ONE);
  });

  it('writes no file when no plugin rests, and forgets a plugin that is gone', async () => {
    const files = storeWith();
    await collectAt({ files, time: '08:00', plugins: [boards] });
    expect(files.written).not.toHaveProperty([TIMES]);
    await collectAt({ files, time: '08:00', plugins: [sales, script('old', 6)] });
    await collectAt({ files, time: '14:00' });
    expect(parsePluginTimes(files.written[TIMES] ?? '').map(({ name }) => name)).toEqual(['sales']);
  });

  it('keeps the last good run of a plugin that waits for the yes of the owner, while another one runs', async () => {
    const files = storeWith();
    await collectAt({ files, time: '02:00' });
    await collectAt({ files, time: '04:00', plugins: [script('other', 6)], waiting: [{ name: 'sales', why: 'changed', files: ['.marcel/plugins/sales.md'] }] });
    await files.writeText(`${HOME}/plugins-approved.json`, JSON.stringify({ version: 1, plugins: [yesTo('sales', '05:00')] }));
    await collectAt({ files, time: '06:00', end: STOPPED });
    const { summary } = await collectAt({ files, time: '08:00' });
    expect(summary.restingPlugins).toMatchObject([{ name: 'sales', dataOf: '2026-12-29T02:00:00.000Z', isStopped: true }]);
  });

  it('starts the plugin when its times cannot be read, and ends well when they cannot be saved', async () => {
    expect(await startedAt({ files: storeWith({ texts: { [TIMES]: '{"plugins": [' } }), time: '10:00' })).toEqual(BOTH);
    const full = storeWith({ failWriteAt: [TIMES] });
    const first = await collectAt({ files: full, time: '08:00' });
    expect([first.summary.ok, first.warned]).toEqual([true, [{ cause: 'write-failed' }]]);
    expect(await startedAt({ files: full, time: '10:00' })).toEqual(BOTH);
  });
});
