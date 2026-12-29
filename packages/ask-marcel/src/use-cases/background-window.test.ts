import { describe, expect, it } from 'bun:test';
import type { Background } from '../domain/background.ts';
import type { BackgroundRun } from '../domain/background-log.ts';
import { parseBackgroundLog } from '../domain/background-log.ts';
import { ok } from '../domain/result.ts';
import type { DiskFake } from '../test-helpers/disk-fake.ts';
import { createDiskFake } from '../test-helpers/disk-fake.ts';
import { createLoggerFake } from '../test-helpers/logger-fake.ts';
import { createProcessesFake } from '../test-helpers/processes-fake.ts';
import type { Collect } from './collect.ts';
import { createBackgroundTick } from './background-tick.ts';
import { createSignedInCollect } from './keep-signed-in.ts';

// The window of the sign-in opens by itself, and it can fail with no clear word that a person is needed: an empty or very slow page, or
// somebody closes it. These tests count the windows of whole days, with the real check of the sign-in and a stand-in for the auth tool.
const [HOME, STORE] = ['C:/work/.marcel', 'C:/work/.marcel/store'];
const [MINUTE, HOUR, DAY] = [60_000, 3_600_000, 86_400_000];
const MONDAY = Date.parse('2026-12-07T00:00:00.000Z');
const ON: Background = { isOn: true, since: '2026-12-01T08:00:00.000Z', days: ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'], from: '07:00', to: '17:00', pausedUntil: null };

// The words of ask-marcel-office-auth 3.x, for a window that brought nothing, and for the ends with no window.
const LATER = 'The browser cookies are kept, and a later run tries again. To sign in now, run `ask-marcel-office-auth login --renew`.';
const UNANSWERED = `The sign-in could not renew itself this time: Microsoft gave no token in time, or there is no network. ${LATER}`;
const PAUSED = 'The last try to renew the sign-in failed a short time ago, so no new window opened. A later run tries again.';
const NOT_REACHED = 'The sign-in page of Microsoft could not be reached, so the sign-in did not renew itself and no window opened.';

type Answer = 'renews' | 'empty-page' | 'no-start' | 'no-network';
type World = {
  readonly disk: DiskFake;
  readonly windows: number[];
  readonly good: number[];
  readonly time: { now: number; endsAt: number };
  readonly startAt: (at: number, answer: Answer) => Promise<void>;
};

// The auth tool: it does nothing while more than 2 hours are left, and after a window that failed it waits 15, 30, then 60 minutes.
const newWorld = (): World => {
  const disk = createDiskFake({ texts: { [`${HOME}/background.json`]: JSON.stringify(ON) } });
  const time = { now: MONDAY, endsAt: MONDAY + 11 * HOUR };
  const [windows, good]: [number[], number[]] = [[], []];
  const tried = { at: 0, failures: 0 };
  const failed = (error: string, errorCode = 'sign_in_not_renewed'): string => JSON.stringify({ ok: false, error, errorCode });
  const renewed = (isNew: boolean): string => JSON.stringify({ ok: true, data: { renewed: isNew, session: { endsAt: new Date(time.endsAt).toISOString() } } });
  const authTool = (answer: Answer): string => {
    if (time.endsAt - time.now > 2 * HOUR) return renewed(false);
    if (tried.failures > 0 && time.now - tried.at < Math.min(15 * 2 ** (tried.failures - 1), 60) * MINUTE) return failed(PAUSED);
    if (answer === 'no-network') return failed(NOT_REACHED);
    windows.push(time.now);
    if (answer === 'renews') {
      time.endsAt = time.now + DAY;
      tried.failures = 0;
      return renewed(true);
    }
    tried.at = time.now;
    tried.failures += 1;
    return answer === 'no-start' ? failed('The browser did not start in time, so the sign-in did not renew itself.', 'browser_launch_timeout') : failed(UNANSWERED);
  };
  const clock = { now: () => new Date(time.now) };
  const collect: Collect = async () => {
    const isGood = time.now < time.endsAt;
    if (isGood) good.push(time.now);
    const at = new Date(time.now).toISOString();
    const row = { source: 'ask-marcel-office-sync', seconds: 1 };
    const sources = [isGood ? { ...row, status: 'done' as const } : { ...row, status: 'failed' as const, reason: 'exit code 1: not signed in: run auth login' }];
    return ok({ ok: isGood, startedAt: at, endedAt: at, storeBusy: false, sources, agentPlugins: [] });
  };
  const startAt = async (at: number, answer: Answer): Promise<void> => {
    time.now = at;
    const processes = { ...createProcessesFake(), run: async () => ok({ exitCode: 0, output: authTool(answer) }) };
    const access = { processes, logger: createLoggerFake(), workspace: 'C:/work', collect, isStoreBusy: async () => false };
    const deps = { files: disk.files, clock, logger: createLoggerFake(), home: HOME, store: STORE, computerZone: 'UTC' };
    await createBackgroundTick({
      ...deps,
      alone: async (work) => work(),
      collect: async (_isComplete, mayOpenWindow) => createSignedInCollect({ ...access, mayOpenWindow })([]),
    })();
  };
  return { disk, windows, good, time, startAt };
};

// Each half hour of some days, as the job of the computer starts it.
const daysOf = async (world: World, days: number, answerAt: (at: number) => Answer): Promise<ReadonlyArray<ReadonlyArray<string>>> => {
  for (let at = MONDAY; at < MONDAY + days * DAY; at += 30 * MINUTE) await world.startAt(at, answerAt(at));
  return Array.from({ length: days }, (_, day) =>
    world.windows.filter((at) => at >= MONDAY + day * DAY && at < MONDAY + (day + 1) * DAY).map((at) => new Date(at).toISOString().slice(11, 16))
  );
};

// What the log says of one start at 9:00, two hours before the end of the sign-in.
const markOf = async (answer: Answer): Promise<BackgroundRun | undefined> => {
  const world = newWorld();
  await world.startAt(MONDAY + 9 * HOUR, answer);
  return parseBackgroundLog(world.disk.texts.get(`${HOME}/background-log.json`) ?? '').runs.at(-1);
};

describe('a window of the sign-in that brought nothing', () => {
  it('comes again one time soon, and then two times a day', async () => {
    expect(await daysOf(newWorld(), 3, () => 'empty-page')).toEqual([
      ['09:00', '09:30'],
      ['07:00', '15:00'],
      ['07:00', '15:00'],
    ]);
  });

  it('is counted also when the browser did not start in time', async () => {
    const [first] = await daysOf(newWorld(), 1, () => 'no-start');

    expect(first).toEqual(['09:00', '09:30']);
  });

  it('never holds back the update while the sign-in is good', async () => {
    const world = newWorld();
    await daysOf(world, 1, () => 'empty-page');

    // Each start from 7:00 to 10:30.
    expect(world.good).toHaveLength(8);
  });

  it('does not hold back the update after a sign-in by hand: the next start works', async () => {
    const world = newWorld();
    for (let at = MONDAY + 7 * HOUR; at <= MONDAY + 12 * HOUR; at += 30 * MINUTE) await world.startAt(at, 'empty-page');
    world.time.endsAt = MONDAY + 36 * HOUR;
    await world.startAt(MONDAY + 12.5 * HOUR, 'empty-page');

    expect(world.good.at(-1)).toBe(MONDAY + 12.5 * HOUR);
  });

  it('is over with a window that works: the next day starts with no hold', async () => {
    const world = newWorld();
    // Slow at 9:00 of each day, and good after it.
    const days = await daysOf(world, 3, (at) => ((at - MONDAY) % DAY === 9 * HOUR ? 'empty-page' : 'renews'));

    expect(days).toEqual([['09:00', '09:30'], ['07:30'], ['07:00']]);
  });

  it('is not held back after the owner switched the update on again', async () => {
    const world = newWorld();
    await daysOf(world, 1, () => 'empty-page');
    await world.disk.files.writeText(`${HOME}/background.json`, JSON.stringify({ ...ON, since: new Date(MONDAY + 12 * HOUR).toISOString() }));
    await world.startAt(MONDAY + 12.5 * HOUR, 'renews');

    expect(new Date(world.windows.at(-1) ?? 0).toISOString()).toBe('2026-12-07T12:30:00.000Z');
  });
});

describe('a check of the sign-in with no window', () => {
  it('costs nothing: when the network is back, the next start renews the sign-in', async () => {
    const world = newWorld();
    const [first] = await daysOf(world, 1, (at) => (at < MONDAY + 10.5 * HOUR ? 'no-network' : 'renews'));

    expect(first).toEqual(['10:30']);
    expect(world.good).toHaveLength(21);
  });

  it('leaves no mark in the log, and a window that brought nothing does', async () => {
    const at = '2026-12-07T09:00:00.000Z';

    expect(await markOf('no-network')).toEqual({ at, result: 'done', kind: 'complete', seconds: 0 });
    expect(await markOf('empty-page')).toEqual({ at, result: 'done', kind: 'complete', seconds: 0, hadWindow: true });
  });
});
