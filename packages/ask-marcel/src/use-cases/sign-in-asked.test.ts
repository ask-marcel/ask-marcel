import { describe, expect, it } from 'bun:test';
import type { Background } from '../domain/background.ts';
import { ok } from '../domain/result.ts';
import type { DiskFake } from '../test-helpers/disk-fake.ts';
import { createDiskFake } from '../test-helpers/disk-fake.ts';
import { createLoggerFake } from '../test-helpers/logger-fake.ts';
import { createProcessesFake } from '../test-helpers/processes-fake.ts';
import { createBackgroundTick } from './background-tick.ts';
import type { Collect } from './collect.ts';
import type { SignInCheck } from './keep-signed-in.ts';
import { createSignedInCollect, WORDS_OF_AUTH } from './keep-signed-in.ts';
import type { Processes } from './ports/processes.ts';
import { createAskedBefore } from './sign-in-asked.ts';

// Microsoft asks for the person in the window that opens by itself, and each such window can send a request to a phone.
const [HOME, USER] = ['C:/work/.marcel', 'C:/Users/ada/AppData/Local/ask-marcel'];
const NOTE = `${USER}/sign-in-asked.json`;
const [MINUTE, HOUR, DAY] = [60_000, 3_600_000, 86_400_000];
const MONDAY = Date.parse('2026-12-07T00:00:00.000Z');
const ON: Background = { isOn: true, since: '2026-12-01T08:00:00.000Z', days: ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'], from: '07:00', to: '17:00', pausedUntil: null };
const TOLD = 'Microsoft asked for your password or your phone, and nobody signed in since. So no window opens by itself.';

type World = {
  readonly disk: DiskFake;
  readonly windows: number[];
  readonly started: string[];
  readonly time: { now: number; endsAt: number };
  readonly check: (isUnattended?: boolean) => Promise<SignInCheck | undefined>;
  readonly startAt: (at: number) => Promise<void>;
  readonly signIn: () => void;
};

// The auth tool as it is: it renews in the last 2 hours, and after a request for the person it opens the next window 6 hours later.
const newWorld = (disk = createDiskFake({ texts: { [`${HOME}/background.json`]: JSON.stringify(ON) } })): World => {
  const time = { now: MONDAY, endsAt: MONDAY + 11 * HOUR };
  const [windows, started]: [number[], string[]] = [[], []];
  const session = (): object => ({ endsAt: new Date(time.endsAt).toISOString() });
  const login = (): object => {
    if (time.endsAt - time.now > 2 * HOUR) return { ok: true, data: { renewed: false, session: session() } };
    if (time.now - (windows.at(-1) ?? 0) >= 6 * HOUR) windows.push(time.now);
    return { ok: false, error: 'Microsoft asked for your password.', errorCode: 'sign_in_needs_person' };
  };
  const processes: Processes = {
    ...createProcessesFake(),
    run: async ([, order = '']) => {
      started.push(order);
      return ok({ exitCode: 0, output: JSON.stringify(order === 'status' ? { ok: true, data: { session: session() } } : login()) });
    },
  };
  const clock = { now: () => new Date(time.now) };
  const asked = createAskedBefore({ files: disk.files, processes, clock, workspace: 'C:/work', userFolder: USER });
  const collect: Collect = async () => {
    const [at, isGood] = [new Date(time.now).toISOString(), time.now < time.endsAt];
    const row = { source: 'ask-marcel-office-sync', seconds: 1 };
    const sources = [isGood ? { ...row, status: 'done' as const } : { ...row, status: 'failed' as const, reason: 'exit code 1: not signed in' }];
    return ok({ ok: isGood, startedAt: at, endedAt: at, storeBusy: false, sources, agentPlugins: [] });
  };
  const access = { processes, logger: createLoggerFake(), workspace: 'C:/work', collect, isStoreBusy: async () => false, asked };
  const check = async (isUnattended?: boolean): Promise<SignInCheck | undefined> => {
    const answer = await createSignedInCollect({ ...access, ...(isUnattended !== undefined && { isUnattended }) })([]);
    return answer.ok ? answer.value.signIn : undefined;
  };
  const startAt = async (at: number): Promise<void> => {
    time.now = at;
    const deps = { files: disk.files, clock, logger: createLoggerFake(), home: HOME, store: `${HOME}/store`, computerZone: 'UTC' };
    await createBackgroundTick({
      ...deps,
      alone: async (work) => work(),
      collect: async (_isComplete, mayOpenWindow) => createSignedInCollect({ ...access, mayOpenWindow, isUnattended: true })([]),
    })();
  };
  const signIn = (): void => {
    time.endsAt = time.now + DAY;
  };
  return { disk, windows, started, time, check, startAt, signIn };
};
const eachHalfHour = async (world: World, from: number, to: number): Promise<void> => {
  for (let at = from; at < to; at += 30 * MINUTE) await world.startAt(at);
};
const timesOf = ({ windows }: World): ReadonlyArray<string> => windows.map((at) => new Date(at).toISOString().slice(0, 16));

describe('after Microsoft asked for the person', () => {
  it('the background opens no other window for days, and the next one comes only after the sign-in of the person', async () => {
    const world = newWorld();
    await eachHalfHour(world, MONDAY, MONDAY + 3 * DAY);
    expect(timesOf(world)).toEqual(['2026-12-07T09:00']);

    world.time.now = MONDAY + 3 * DAY + 8 * HOUR;
    world.signIn();
    await eachHalfHour(world, MONDAY + 3 * DAY + 8.5 * HOUR, MONDAY + 5 * DAY);
    expect(timesOf(world)).toEqual(['2026-12-07T09:00', '2026-12-11T07:00']);
  });

  it('a run that started by itself says that the person is needed, and starts no sign-in', async () => {
    const world = newWorld();
    world.time.now = MONDAY + 10 * HOUR;
    await world.check(true);
    expect(world.started).toEqual(['login', 'status']);
    expect(await world.check(true)).toEqual({ status: 'needs-owner', reason: TOLD });
    expect(world.started).toEqual(['login', 'status', 'status']);
    expect(JSON.parse(world.disk.texts.get(NOTE) ?? '')).toEqual({ at: '2026-12-07T10:00:00.000Z', endsAt: '2026-12-07T11:00:00.000Z' });
  });

  it('a run of the person opens a window as before, and its request holds the background back too', async () => {
    const world = newWorld();
    world.time.now = MONDAY + 9 * HOUR;
    await world.check();
    world.time.now = MONDAY + 15 * HOUR;
    await world.check(false);
    expect(timesOf(world)).toEqual(['2026-12-07T09:00', '2026-12-07T15:00']);
    await eachHalfHour(world, MONDAY + 1.3 * DAY, MONDAY + 2 * DAY);
    expect(world.windows).toHaveLength(2);
  });

  it('the note goes with the sign-in of the person', async () => {
    const world = newWorld();
    world.time.now = MONDAY + 10 * HOUR;
    await world.check(true);
    world.signIn();
    expect(await world.check(true)).toMatchObject({ status: 'ok' });
    expect(world.disk.texts.has(NOTE)).toBe(false);
  });

  it('a good check of a run of the person ends the wait, also when the note has the end of his new sign-in', async () => {
    const world = newWorld();
    world.time.now = MONDAY + 10 * HOUR;
    world.signIn();
    world.disk.texts.set(NOTE, JSON.stringify({ at: '2026-12-07T10:00:00.000Z', endsAt: new Date(world.time.endsAt).toISOString() }));
    expect(await world.check(true)).toMatchObject({ status: 'needs-owner' });
    expect(await world.check()).toMatchObject({ status: 'ok' });
    expect(world.disk.texts.has(NOTE)).toBe(false);
  });

  it('a check with no request writes no note', async () => {
    const world = newWorld();
    await world.check(true);
    expect(world.disk.texts.has(NOTE)).toBe(false);
  });

  it('a note that cannot be written costs nothing: the check ends as before', async () => {
    const world = newWorld(createDiskFake({ fail: { write: NOTE } }));
    world.time.now = MONDAY + 10 * HOUR;
    expect(await world.check(true)).toEqual({ status: 'needs-owner', reason: 'Microsoft asked for your password.' });
  });
});

it('the status of the sign-in gets one minute, and one that does not answer lets no window open', async () => {
  const disk = createDiskFake({ texts: { [NOTE]: JSON.stringify({ at: '2026-12-07T10:00:00.000Z', endsAt: null }) } });
  const processes = createProcessesFake();
  const asked = createAskedBefore({ files: disk.files, processes, clock: { now: () => new Date(MONDAY) }, workspace: 'C:/work', userFolder: USER });
  expect(await asked.isOpen()).toBe(true);
  expect(processes.started).toEqual([{ command: ['ask-marcel-office-auth', 'status', '--output=json'], cwd: 'C:/work', timeoutMs: 60_000, wholeStdout: true }]);
});

it('a second request with no answer of the status keeps the end of the first one', async () => {
  const [disk, processes] = [createDiskFake({ texts: { [NOTE]: JSON.stringify({ at: '2026-12-06T10:00:00.000Z', endsAt: '2026-12-07T11:00:00.000Z' }) } }), createProcessesFake()];
  await createAskedBefore({ files: disk.files, processes, clock: { now: () => new Date(MONDAY) }, workspace: 'C:/work', userFolder: USER }).note('needs-owner');
  expect(JSON.parse(disk.texts.get(NOTE) ?? 'null')).toEqual({ at: '2026-12-07T00:00:00.000Z', endsAt: '2026-12-07T11:00:00.000Z' });
});

const collectNothing: Collect = async () => ok({ ok: true, startedAt: '', endedAt: '', storeBusy: false, sources: [], agentPlugins: [] });

it('with no folder of the user, nothing keeps the request, and the check runs as before', async () => {
  const processes = createProcessesFake();
  await createSignedInCollect({ processes, logger: createLoggerFake(), workspace: 'C:/work', collect: collectNothing, isStoreBusy: async () => false, isUnattended: true })([]);
  expect(processes.started.map(({ command }) => command[1])).toEqual(['login']);
});

it('the build of the package looks for each word of the auth tool that the check knows', () => {
  expect(WORDS_OF_AUTH).toEqual(['The sign-in could not renew itself this time', 'browser_launch_timeout', 'sign_in_needs_person', 'browser_missing']);
});
