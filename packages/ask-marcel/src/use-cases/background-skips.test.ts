import { describe, expect, it } from 'bun:test';
import { parseSkips, skippedOf } from '../domain/background-skips.ts';
import { createDiskFake } from '../test-helpers/disk-fake.ts';
import type { DiskFake, DiskFakeSeed } from '../test-helpers/disk-fake.ts';
import { createLoggerFake } from '../test-helpers/logger-fake.ts';
import { createProcessesFake } from '../test-helpers/processes-fake.ts';
import type { Result } from '../domain/result.ts';
import { ok } from '../domain/result.ts';
import type { SignedInSummary } from './keep-signed-in.ts';
import type { StepError } from './ports/step-error.ts';
import { createAlone } from './alone.ts';
import { createBackgroundTick } from './background-tick.ts';
import type { BackgroundDeps, BackgroundStatus } from './background.ts';
import { createBackground } from './background.ts';

const HOME = 'C:/work/.marcel';
const SKIPS = `${HOME}/background-skips.json`;
// Monday, 10:00 in Paris.
const NOW = '2026-12-07T09:00:00.000Z';
const ON = { isOn: true, since: '2026-12-01T08:00:00.000Z', days: ['mon'], from: '07:00', to: '17:00', pausedUntil: null };
const PLAN = { [`${HOME}/open-plan.json`]: JSON.stringify({ at: '2026-12-07T08:30:00.000Z' }) };
const COLLECTED: SignedInSummary = {
  ok: true,
  startedAt: NOW,
  endedAt: NOW,
  storeBusy: false,
  sources: [],
  agentPlugins: [],
  signIn: { status: 'ok', renewed: false, endsAt: null },
};
const textOf = (...skips: ReadonlyArray<unknown>): string => JSON.stringify({ skips });
const diskWith = (texts: Readonly<Record<string, string>>, fail: DiskFakeSeed['fail'] = {}): DiskFake =>
  createDiskFake({ texts: { [`${HOME}/background.json`]: JSON.stringify(ON), ...texts }, fail });

const depsOf = (disk: DiskFake, now: string): BackgroundDeps => ({
  files: disk.files,
  clock: { now: () => new Date(now) },
  processes: createProcessesFake({}, { running: [7, 8] }),
  pid: 7,
  home: HOME,
  store: `${HOME}/store`,
  computerZone: 'Europe/Paris',
});
const tick = async (disk: DiskFake, now = NOW): Promise<string> => {
  const deps = { ...depsOf(disk, now), logger: createLoggerFake() };
  const alone = createAlone({ ...deps, folders: disk.folders, name: 'background', step: 'background' });
  const collect = async (): Promise<Result<SignedInSummary, StepError>> => ok(COLLECTED);
  const done = await createBackgroundTick({ ...deps, alone, collect })();
  return done.ok ? done.value.result : done.error.cause;
};
const skippedIn = async (disk: DiskFake, now = NOW): Promise<BackgroundStatus['skipped']> => {
  const done = await createBackground({ ...depsOf(disk, now), job: undefined, workspace: 'C:/work' })({ kind: 'status' });
  return done.ok ? done.value.skipped : [];
};

describe('a start of the background update that did no update', () => {
  it('stands in the answer of background, with the count, the last time and the reason', async () => {
    const disk = diskWith(PLAN);
    const results = [await tick(disk), await tick(disk, '2026-12-07T09:30:00.000Z')];

    expect(results).toEqual(['plan-open', 'plan-open']);
    expect(await skippedIn(disk)).toEqual([{ count: 1, last: NOW, reason: 'a plan was being made, or a run ended without `done`: the update waits two hours after its collect' }]);
    expect(await skippedIn(disk, '2026-12-07T10:00:00.000Z')).toMatchObject([{ count: 2, last: '2026-12-07T09:30:00.000Z' }]);
  });

  it('names another update at work', async () => {
    const disk = diskWith({ [`${HOME}/background.lock`]: JSON.stringify({ pid: 8, at: NOW }) });

    expect(await tick(disk)).toBe('busy');
    expect(await skippedIn(disk)).toEqual([{ count: 1, last: NOW, reason: 'another update or collect was at work' }]);
  });

  it('is not kept when the update worked, and the answer has no such field then', async () => {
    const disk = diskWith({});

    expect(await tick(disk)).toBe('done');
    expect(disk.texts.has(SKIPS)).toBe(false);
    expect(await skippedIn(disk)).toBeUndefined();
  });

  it('is the only one in its file after the first one', async () => {
    const disk = diskWith(PLAN);
    await tick(disk);

    expect(JSON.parse(disk.texts.get(SKIPS) ?? '')).toEqual({ skips: [{ at: NOW, result: 'plan-open' }] });
  });

  it('changes nothing else when it cannot be written', async () => {
    expect(await tick(diskWith(PLAN, { write: SKIPS }))).toBe('plan-open');
  });
});

describe('the kept starts', () => {
  it('are those of the last day, and a broken entry is left out', () => {
    const good = { at: '2026-12-06T09:00:00.001Z', result: 'busy' };
    const text = textOf(
      { at: '2026-12-06T09:00:00.000Z', result: 'busy' },
      good,
      { at: '2026-12-07T09:00:01.000Z', result: 'busy' },
      { at: 'x', result: 'busy' },
      { at: NOW, result: 'done' },
      { at: NOW, result: 1 },
      null
    );

    expect(parseSkips(text, new Date(NOW))).toEqual([{ at: good.at, result: 'busy' }]);
    for (const broken of ['', '{"skips": 1}', '[']) expect(parseSkips(broken, new Date(NOW))).toEqual([]);
  });

  it('have one entry for each reason', () => {
    const skips = [
      { at: '2026-12-07T07:00:00.000Z', result: 'busy' },
      { at: '2026-12-07T08:00:00.000Z', result: 'needs-owner' },
      { at: NOW, result: 'busy' },
    ] as const;

    expect(skippedOf(skips)).toEqual([
      { count: 1, last: '2026-12-07T08:00:00.000Z', reason: 'the sign-in needs you, and the update does not ask again each half hour' },
      { count: 2, last: NOW, reason: 'another update or collect was at work' },
    ]);
  });
});
