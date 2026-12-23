import { describe, expect, it } from 'bun:test';
import { createClockFake } from '../test-helpers/clock-fake.ts';
import { createFilesFake } from '../test-helpers/files-fake.ts';
import type { FilesFakeSeed } from '../test-helpers/files-fake.ts';
import { createLoggerFake } from '../test-helpers/logger-fake.ts';
import { createProcessesFake } from '../test-helpers/processes-fake.ts';
import { createStoreFake } from '../test-helpers/store-fake.ts';
import { createCollect } from './collect.ts';
import { createStoreSetup } from './store-setup.ts';
import { storeZone } from './store-zone.ts';

const START = '2026-12-23T08:00:00.000Z';
const [WORKSPACE, HOME, STORE] = ['work', 'work/.marcel', 'work/.marcel/store'];
const MARKER = `${HOME}/store-sync.json`;
const PROFILE = `${HOME}/memory/profile.md`;

// A store that keeps the zone `kept`.
const seedOf = (profile: string | undefined, kept = 'UTC'): FilesFakeSeed => ({
  texts: {
    ...(profile !== undefined && { [PROFILE]: `# Owner\n\n- ${profile}\n` }),
    [`${STORE}/.sync-settings.json`]: JSON.stringify({ sinceDays: 3, timezone: kept }),
  },
  entries: { [STORE]: [{ name: 'Mailbox', isFolder: true, modifiedAt: START }] },
});
// A computer with no store yet.
const newStore = (profile: string): FilesFakeSeed => ({ ...seedOf(profile), texts: { [PROFILE]: profile }, entries: {} });

type Started = { readonly command: ReadonlyArray<string> | undefined; readonly zoneKept: string | undefined; readonly zoneChanged?: string };

// The command of the sync tool that one update, or one set-up, starts, and the line on the zone in its output.
const update = async (seed: FilesFakeSeed, running: ReadonlyArray<number> = []): Promise<Started> => {
  const processes = createProcessesFake({}, { running });
  const places = { store: STORE, workspace: WORKSPACE, marker: MARKER, home: HOME };
  const done = await createCollect({ files: createFilesFake(seed), processes, clock: createClockFake(START, 1), logger: createLoggerFake(), ...places })([]);
  return {
    command: processes.started[0]?.command,
    zoneKept: done.ok ? done.value.zoneKept : 'failed',
    ...(done.ok && done.value.zoneChanged !== undefined && { zoneChanged: done.value.zoneChanged }),
  };
};
const updateWith = async (seed: FilesFakeSeed): Promise<ReadonlyArray<string> | undefined> => {
  const { command } = await update(seed);
  return command;
};
const setup = async (seed: FilesFakeSeed, start: 'wait' | 'child' | 'background'): Promise<Started> => {
  const processes = createProcessesFake();
  const places = { store: STORE, workspace: WORKSPACE, marker: MARKER, home: HOME };
  const storeSetup = createStoreSetup({
    processes,
    files: createFilesFake(seed),
    reader: createStoreFake(),
    clock: createClockFake(START, 1),
    logger: createLoggerFake(),
    ...places,
    pid: 100,
    self: ['ask-marcel'],
  });
  const [window, sources] = [{ sinceDays: 3 }, ['--mailbox']];
  const runs = {
    wait: async () => storeSetup.wait(window, sources),
    child: async () => storeSetup.child(window, sources, START),
    background: async () => storeSetup.background(window, sources),
  };
  const done = await runs[start]();
  // A background set-up runs no sync tool itself: its child does.
  return {
    command: processes.started[0]?.command,
    zoneKept: done.ok ? done.value.zoneKept : 'failed',
    ...(done.ok && done.value.zoneChanged !== undefined && { zoneChanged: done.value.zoneChanged }),
  };
};
const setupWith = async (seed: FilesFakeSeed, start: 'wait' | 'child'): Promise<ReadonlyArray<string> | undefined> => {
  const { command } = await setup(seed, start);
  return command;
};

const reasonOf = (zone: string): string => `the store keeps the zone UTC, not ${zone} of the profile: a move to the west can lose chat messages from the notes`;
const UPDATE = ['ask-marcel-office-sync', 'update', '--out', STORE, '--keep-runs', '30'];
const SETUP = ['ask-marcel-office-sync', '--out', STORE, '--keep-runs', '30', '--since-days', '3'];

describe('the time zone of the owner, for the sync tool', () => {
  it('each update of the store gets the zone of the profile, so an existing store gets it too', async () => {
    expect(await updateWith(seedOf('Time zone: Asia/Singapore (owner, 2026-12-01)'))).toEqual([...UPDATE, '--timezone', 'Asia/Singapore']);
    expect(await updateWith(seedOf('Time zone: UTC'))).toEqual([...UPDATE, '--timezone', 'UTC']);
  });

  it('the set-up of the store gets it, also in the background process', async () => {
    const seed = seedOf('Time zone: Europe/Paris');

    expect(await setupWith(seed, 'wait')).toEqual([...SETUP, '--timezone', 'Europe/Paris', '--yes', '--mailbox']);
    expect(await setupWith(seed, 'child')).toEqual([...SETUP, '--timezone', 'Europe/Paris', '--yes', '--mailbox']);
  });

  // The sync tool refuses a name that is not in its list, and then the whole update fails.
  it.each([
    ['there is no profile', undefined],
    ['the profile has no line for it', 'Name: Test Owner'],
    ['the line holds a Windows name', 'Time zone: Singapore Standard Time, UTC+8'],
    ['the line holds a name that no clock knows', 'Time zone: Asia/Nowhere'],
  ])('the sync tool keeps its own zone when %s', async (_, profile) => {
    expect(await updateWith(seedOf(profile))).toEqual(UPDATE);
    expect(await setupWith(seedOf(profile), 'wait')).toEqual([...SETUP, '--yes', '--mailbox']);
  });

  // The sync tool knows only the present name of each zone.
  it.each([
    ['Asia/Calcutta', 'Asia/Kolkata'],
    ['Asia/Saigon', 'Asia/Ho_Chi_Minh'],
    ['Europe/Kiev', 'Europe/Kyiv'],
    ['asia/singapore', 'Asia/Singapore'],
  ])('an old name or small letters (%s) go to the sync tool as the name that it knows', async (old, known) => {
    expect(await updateWith(seedOf(`Time zone: ${old}`))).toEqual([...UPDATE, '--timezone', known]);
  });

  // In a store that gets a zone more to the west, chat messages can miss from the notes.
  it.each([
    ['is west of the zone of the store all year', 'America/New_York', 'UTC'],
    ['is west of it in summer only', 'Africa/Tunis', 'Europe/Paris'],
    ['is west of it in winter only', 'Europe/London', 'Africa/Lagos'],
    ['is west of it in the southern summer only', 'Australia/Brisbane', 'Australia/Sydney'],
  ])('a zone that %s is not passed, and the output says so', async (_, zone, kept) => {
    const zoneKept = `the store keeps the zone ${kept}, not ${zone} of the profile: a move to the west can lose chat messages from the notes`;
    const seed = seedOf(`Time zone: ${zone}`, kept);

    expect(await update(seed)).toEqual({ command: UPDATE, zoneKept });
    expect(await setup(seed, 'wait')).toEqual({ command: [...SETUP, '--yes', '--mailbox'], zoneKept });
    expect(await setup(seed, 'background')).toEqual({ command: undefined, zoneKept });
  });

  // A Mac knows Asia/Calcutta, Windows knows Asia/Kolkata: with the name of the system in it, the reason changes with each system.
  it.each([
    [
      'is west of the zone of the store',
      'Asia/Shanghai',
      'the store keeps the zone Asia/Shanghai, not Asia/Calcutta of the profile: a move to the west can lose chat messages from the notes',
    ],
    ['waits for a store that names no zone', '', 'the store does not say yet which zone it keeps, so Asia/Calcutta of the profile waits for a later update'],
  ])('a zone that %s has its name of the profile in the output, so two systems on one folder say it one time', async (_, kept, zoneKept) => {
    const seed = seedOf('Time zone: Asia/Calcutta', kept);
    const said = { ...seed, texts: { ...seed.texts, [`${HOME}/zone-kept.json`]: `${JSON.stringify({ zoneKept })}\n` } };

    expect(await update(seed)).toEqual({ command: UPDATE, zoneKept });
    expect(await update(said)).toEqual({ command: UPDATE, zoneKept: undefined });
  });

  it('a zone with the same time all year, or one that is never west, is passed with no line in the output', async () => {
    expect(await update(seedOf('Time zone: Africa/Abidjan'))).toEqual({ command: [...UPDATE, '--timezone', 'Africa/Abidjan'], zoneKept: undefined });
    expect(await update(seedOf('Time zone: Asia/Singapore', 'Asia/Singapore'))).toEqual({ command: [...UPDATE, '--timezone', 'Asia/Singapore'], zoneKept: undefined });
  });

  // The evening messages of one day are then in the notes of two days, one time.
  it.each([
    ['Asia/Singapore', 'UTC'],
    ['Europe/London', 'UTC'],
  ])('a store that gets the zone %s in place of %s says that chat messages can stand in two notes', async (zone, kept) => {
    const zoneChanged = `the zone of the store changes from ${kept} to ${zone}: in this run or a later one, some evening chat messages can stand in the notes of two days. Count each one time, and not as news`;
    const seed = seedOf(`Time zone: ${zone}`, kept);

    expect(await update(seed)).toEqual({ command: [...UPDATE, '--timezone', zone], zoneKept: undefined, zoneChanged });
    expect(await setup(seed, 'wait')).toEqual({ command: [...SETUP, '--timezone', zone, '--yes', '--mailbox'], zoneKept: undefined, zoneChanged });
    expect(await setup(seed, 'background')).toEqual({ command: undefined, zoneKept: undefined, zoneChanged });
  });

  it.each(['Asia/Singapore', 'America/New_York', 'UTC'])('a store with sources that names no zone does not get %s, to the east or to the west', async (zone) => {
    const seed = { ...seedOf(undefined), texts: { [PROFILE]: `- Time zone: ${zone}` } };
    const zoneKept = `the store does not say yet which zone it keeps, so ${zone} of the profile waits for a later update`;

    expect(await update(seed)).toEqual({ command: UPDATE, zoneKept });
    expect(await setup(seed, 'wait')).toEqual({ command: [...SETUP, '--yes', '--mailbox'], zoneKept });
  });

  // The first command of 0.3.0 gives the settings their new name, and leaves a notice at the old one, also with a zone.
  it('the zone of a store comes from its settings with the old name, until the new name is there', async () => {
    const [profile, old, current] = ['- Time zone: Europe/Paris', `${STORE}/.decant.json`, `${STORE}/.sync-settings.json`];
    const seed = seedOf(undefined);
    const texts = { [PROFILE]: profile, [old]: JSON.stringify({ timezone: 'Asia/Singapore' }) };

    const zoneKept = 'the store keeps the zone Asia/Singapore, not Europe/Paris of the profile: a move to the west can lose chat messages from the notes';

    expect(await update({ ...seed, texts })).toEqual({ command: UPDATE, zoneKept });
    expect(await updateWith({ ...seed, texts: { ...texts, [current]: JSON.stringify({ timezone: 'UTC' }) } })).toEqual([...UPDATE, '--timezone', 'Europe/Paris']);
  });

  it('a new store gets the zone, wherever it is; a store that names no zone keeps what it has, until it names one', async () => {
    expect(await setup(newStore('Time zone: America/New_York'), 'wait')).toEqual({
      command: [...SETUP, '--timezone', 'America/New_York', '--yes', '--mailbox'],
      zoneKept: undefined,
    });

    for (const kept of [undefined, 'Not/AZone']) {
      const seed = seedOf('Time zone: Asia/Singapore', kept);
      const zoneKept = 'the store does not say yet which zone it keeps, so Asia/Singapore of the profile waits for a later update';
      const texts = kept === undefined ? { [PROFILE]: '- Time zone: Asia/Singapore' } : (seed.texts ?? {});
      expect(await update({ ...seed, texts })).toEqual({ command: UPDATE, zoneKept });
    }
  });

  it('the reason that the store keeps its zone comes one time, and again only when it changes or cannot be written down', async () => {
    const west = seedOf('Time zone: America/New_York');
    const said = (zone: string): string => `${JSON.stringify({ zoneKept: reasonOf(zone) })}\n`;
    const after = (zone: string): FilesFakeSeed => ({ ...west, texts: { ...west.texts, [`${HOME}/zone-kept.json`]: said(zone) } });

    expect(await update(after('America/New_York'))).toEqual({ command: UPDATE, zoneKept: undefined });
    expect(await update(after('America/Chicago'))).toEqual({ command: UPDATE, zoneKept: reasonOf('America/New_York') });
    expect(await update({ ...west, failWriteAt: [`${HOME}/zone-kept.json`] })).toEqual({ command: UPDATE, zoneKept: reasonOf('America/New_York') });

    const files = createFilesFake(west);
    const places = { files, store: STORE, home: HOME };
    const [first, second] = [await storeZone(places, new Date(START)), await storeZone(places, new Date(START))];
    expect([first.said, second]).toEqual([{ zoneKept: reasonOf('America/New_York') }, { flags: [], said: {} }]);
  });

  it('while a store sync runs, a collect gives no line on the zone: it starts no update', async () => {
    const sync = { pid: 7, startedAt: START, window: { sinceDays: 3 }, sources: ['--mailbox'], background: true, earlier: null, end: null };
    for (const zone of ['Asia/Singapore', 'America/New_York']) {
      const seed = seedOf(`Time zone: ${zone}`);
      expect(await update({ ...seed, texts: { ...seed.texts, [MARKER]: JSON.stringify(sync) } }, [7])).toEqual({ command: undefined, zoneKept: undefined });
    }
  });

  it('a runtime with no clock for zones passes no zone and says so, also for a new store', async () => {
    const clock = Object.getOwnPropertyDescriptor(globalThis, 'Temporal') ?? {};
    const zoneKept = 'this program cannot compare time zones, so the store does not get the zone of the profile';
    Reflect.deleteProperty(globalThis, 'Temporal');
    try {
      expect(await update(seedOf('Time zone: Asia/Singapore'))).toEqual({ command: UPDATE, zoneKept });
      expect(await setup(newStore('Time zone: Asia/Singapore'), 'wait')).toEqual({ command: [...SETUP, '--yes', '--mailbox'], zoneKept });
      expect(await update(seedOf('Name: Test Owner'))).toEqual({ command: UPDATE, zoneKept: undefined });
    } finally {
      Object.defineProperty(globalThis, 'Temporal', clock);
    }
  });
});
