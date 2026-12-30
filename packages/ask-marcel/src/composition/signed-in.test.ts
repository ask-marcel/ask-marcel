import { describe, expect, it } from 'bun:test';
import { ok } from '../domain/result.ts';
import type { ProcessRun } from '../use-cases/ports/processes.ts';
import type { Collect } from '../use-cases/collect.ts';
import { createClockFake } from '../test-helpers/clock-fake.ts';
import type { DiskFake } from '../test-helpers/disk-fake.ts';
import { createDiskFake } from '../test-helpers/disk-fake.ts';
import { createLoggerFake } from '../test-helpers/logger-fake.ts';
import type { ProcessesFake } from '../test-helpers/processes-fake.ts';
import { createProcessesFake } from '../test-helpers/processes-fake.ts';
import type { SignInPlace } from './signed-in.ts';
import { collectOfRun, tickFor } from './signed-in.ts';

// What `main.ts` puts together: Microsoft asked for the person, and what starts by itself opens no other window.
const NOON = '2026-12-07T12:00:00.000Z';
const NOTE = 'C:/Users/ada/AppData/Local/ask-marcel/sign-in-asked.json';
const [NORTH, SOUTH] = ['C:/north', 'C:/south'];
const ON = JSON.stringify({ isOn: true, since: '2026-12-01T08:00:00.000Z', days: ['mon'], from: '07:00', to: '17:00', pausedUntil: null });
const [LOGIN, STATUS] = ['ask-marcel-office-auth login --keep-alive --output=json', 'ask-marcel-office-auth status --output=json'];
const said = (answer: object): ReturnType<typeof ok<ProcessRun>> => ok({ exitCode: 0, output: JSON.stringify(answer) });
const REFUSED = said({ ok: false, error: 'Microsoft asked for your password.', errorCode: 'sign_in_needs_person' });
const ENDS = said({ ok: true, data: { session: { endsAt: '2026-12-07T13:00:00.000Z' } } });

const collect: Collect = async () => ok({ ok: true, startedAt: NOON, endedAt: NOON, storeBusy: false, sources: [], agentPlugins: [] });

type World = { readonly place: SignInPlace; readonly disk: DiskFake; readonly processes: ProcessesFake; readonly logins: () => number };
const newWorld = (texts: Readonly<Record<string, string>> = {}, isPackage = true): World => {
  const [disk, processes] = [createDiskFake({ texts: { [`${NORTH}/.marcel/background.json`]: ON, ...texts } }), createProcessesFake({ [LOGIN]: REFUSED, [STATUS]: ENDS })];
  const program = { isPackage, platform: 'win32', environment: { LOCALAPPDATA: String.raw`C:\Users\ada\AppData\Local` } };
  const place = { ...program, files: disk.files, processes, logger: createLoggerFake(), clock: createClockFake(NOON, 0), workspace: NORTH, isStoreBusy: async () => false };
  return { place, disk, processes, logins: () => processes.started.filter(({ command }) => command[1] === 'login').length };
};
const ASKED = { [NOTE]: JSON.stringify({ at: '2026-12-07T11:00:00.000Z', endsAt: '2026-12-07T13:00:00.000Z' }) };

describe('the collect of a run', () => {
  it('keeps the request of Microsoft in the folder of the user', async () => {
    const world = newWorld();
    await collectOfRun(world.place, collect, undefined)([]);
    expect(JSON.parse(world.disk.texts.get(NOTE) ?? 'null')).toEqual({ at: NOON, endsAt: '2026-12-07T13:00:00.000Z' });
  });

  it('opens no window after the request with nobody there, and opens one as before with the person', async () => {
    const world = newWorld(ASKED);
    await collectOfRun(world.place, collect, true)([]);
    expect(world.logins()).toBe(0);
    await collectOfRun(world.place, collect, undefined)([]);
    expect(world.logins()).toBe(1);
  });

  it('keeps nothing outside the program of the package', async () => {
    const world = newWorld({}, false);
    await collectOfRun(world.place, collect, true)([]);
    expect(world.logins()).toBe(1);
    expect(world.disk.texts.has(NOTE)).toBe(false);
  });
});

const start = async (world: World, folders: ReadonlyArray<string> | undefined): Promise<ReadonlyArray<boolean>> => {
  const { files, logger, clock } = world.place;
  const deps = { files, logger, clock, home: `${NORTH}/.marcel`, store: `${NORTH}/.marcel/store`, computerZone: 'UTC' };
  const complete: boolean[] = [];
  const collectOf = (isComplete: boolean): Collect => {
    complete.push(isComplete);
    return collect;
  };
  const job = folders === undefined ? undefined : { folders: async () => folders };
  await tickFor({ ...deps, alone: async (work) => work(), place: world.place, job, collectOf })();
  return complete;
};
const run = (at: string): object => ({ at, result: 'done', kind: 'small', hadWindow: true });

describe('one start of the background update', () => {
  it('is a start with nobody there: after the request it opens no window', async () => {
    const world = newWorld(ASKED);
    expect(await start(world, [NORTH])).toEqual([true]);
    expect(world.logins()).toBe(0);
  });

  it('keeps the request too', async () => {
    const world = newWorld();
    await start(world, [NORTH]);
    expect(world.logins()).toBe(1);
    expect(world.disk.texts.has(NOTE)).toBe(true);
  });

  it('counts the windows of each work folder of the job, and works on a computer that cannot have one', async () => {
    const log = JSON.stringify({ lastGood: null, runs: [run('2026-12-07T10:00:00.000Z'), run('2026-12-07T10:30:00.000Z')] });
    const other = { [`${SOUTH}/.marcel/background-log.json`]: log };
    const [together, alone] = [newWorld(other), newWorld(other)];
    await start(together, [NORTH, SOUTH]);
    expect(together.logins()).toBe(0);
    await start(alone, undefined);
    expect(alone.logins()).toBe(1);
  });
});
