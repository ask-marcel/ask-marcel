import { describe, expect, it } from 'bun:test';
import { ok } from '../domain/result.ts';
import type { StoreSync } from '../domain/store-sync.ts';
import { createClockFake } from '../test-helpers/clock-fake.ts';
import { createFilesFake } from '../test-helpers/files-fake.ts';
import type { FilesFake } from '../test-helpers/files-fake.ts';
import { createLoggerFake } from '../test-helpers/logger-fake.ts';
import { createProcessesFake } from '../test-helpers/processes-fake.ts';
import { createStoreFake } from '../test-helpers/store-fake.ts';
import { createCollect } from './collect.ts';
import { createStoreSetup } from './store-setup.ts';

const HOME = 'work/.marcel';
const STORE = `${HOME}/store`;
const MARKER = `${HOME}/store-sync.json`;
const GIVEN = `${HOME}/todo-lists.json`;
const SETTINGS = `${STORE}/.sync-settings.json`;
const START = '2026-12-23T08:00:00.000Z';
const PLAIN = `ask-marcel-office-sync update --out ${STORE} --keep-runs 30`;
const WITH_ALL = `${PLAIN} --todo-lists all`;

const SET_UP = ['--mailbox', '--calendar', '--todo-lists', 'all', '--people', '--chats', 'all'];
const recordOf = (sources: ReadonlyArray<string>): string =>
  JSON.stringify({
    pid: 1,
    startedAt: '2026-12-01T08:00:00.000Z',
    window: { sinceDays: 3 },
    sources,
    background: false,
    earlier: null,
    end: { endedAt: '2026-12-01T08:10:00.000Z', ok: true, exitCode: 0, lastLine: 'done' },
  } satisfies StoreSync);

const folder = (name: string): { name: string; isFolder: true; modifiedAt: string } => ({ name, isFolder: true, modifiedAt: START });

type Seed = { readonly sources?: ReadonlyArray<string>; readonly settings?: string; readonly lists?: ReadonlyArray<string>; readonly texts?: Readonly<Record<string, string>> };

const diskOf = ({ sources, settings = '{"sinceDays":3}', lists, texts = {} }: Seed): FilesFake =>
  createFilesFake({
    entries: { [STORE]: [folder('Mailbox')], ...(lists !== undefined && { [`${STORE}/To Do`]: lists.map((name) => folder(name)) }) },
    texts: { [SETTINGS]: settings, ...(sources !== undefined && { [MARKER]: recordOf(sources) }), ...texts },
  });

// The command line of the store update of one collect.
const updateOf = async (files: FilesFake, exitCode = 0): Promise<string | undefined> => {
  const processes = createProcessesFake({ [WITH_ALL]: ok({ exitCode, output: 'end' }) });
  const deps = { files, processes, clock: createClockFake(START, 30), logger: createLoggerFake(), store: STORE, workspace: 'work', marker: MARKER, home: HOME };
  await createCollect(deps)([]);
  return processes.started.at(0)?.command.join(' ');
};

describe('the choice of every To Do list, for a store of an older version', () => {
  it('goes to the store update one time, and the next collect is plain again', async () => {
    const files = diskOf({ sources: SET_UP });

    expect([await updateOf(files), await updateOf(files)]).toEqual([WITH_ALL, PLAIN]);
  });

  it('goes again when the store update failed, and not when only some items failed', async () => {
    const files = diskOf({ sources: SET_UP });

    expect([await updateOf(files, 1), await updateOf(files, 3), await updateOf(files)]).toEqual([WITH_ALL, WITH_ALL, PLAIN]);
  });

  it('goes too when a later sync added other sources to the lists of the set-up', async () => {
    expect(await updateOf(diskOf({ sources: ['--teams', 'all'], lists: ['Tasks'] }))).toBe(WITH_ALL);
  });

  it('is read from the settings with the old name too', async () => {
    const texts = { [`${STORE}/.decant.json`]: '{"sinceDays":3}', [MARKER]: recordOf(SET_UP) };
    const entries = { [STORE]: [folder('Mailbox')] };

    expect(await updateOf(createFilesFake({ entries, texts }))).toBe(WITH_ALL);
  });

  it.each([
    ['the owner named single lists', { sources: ['--mailbox', '--todo-list', 'Tasks'], lists: ['Tasks'] }],
    ['no sync of the skill made the store', { lists: ['Tasks'] }],
    ['the store has no To Do list', { sources: ['--teams', 'all'] }],
    ['the folder of the lists is empty', { sources: ['--teams', 'all'], lists: [] }],
  ])('does not go when %s', async (_, seed) => {
    const files = diskOf(seed);

    expect([await updateOf(files), files.written[GIVEN]]).toEqual([PLAIN, undefined]);
  });

  it('does not go when the settings cannot be read', async () => {
    const files = createFilesFake({ entries: { [STORE]: [folder('Mailbox')] }, texts: { [MARKER]: recordOf(SET_UP) } });

    expect(await updateOf(files)).toBe(PLAIN);
  });

  it('is not given back when the owner took it out of the settings', async () => {
    const first = diskOf({ sources: SET_UP, settings: '{"sinceDays":3,"todoLists":"all"}' });
    expect(await updateOf(first)).toBe(PLAIN);

    const later = diskOf({ sources: SET_UP, texts: { [GIVEN]: first.written[GIVEN] ?? 'not written' } });
    expect(first.written[GIVEN]).toBeDefined();
    expect(await updateOf(later)).toBe(PLAIN);
  });
});

const setUp = async (files: FilesFake, sources: ReadonlyArray<string>, exitCode = 0): Promise<void> => {
  const command = ['ask-marcel-office-sync', '--out', STORE, '--keep-runs', '30', '--since', 'all', '--yes', ...sources].join(' ');
  const deps = { files, clock: createClockFake(START, 30), logger: createLoggerFake(), store: STORE, workspace: 'work', marker: MARKER, home: HOME, pid: 1, self: [] };
  const setup = createStoreSetup({ ...deps, processes: createProcessesFake({ [command]: ok({ exitCode, output: 'end' }) }), reader: createStoreFake() });
  await setup.wait({ since: 'all' }, sources);
};

describe('the choice of every To Do list, for a store that the skill sets up', () => {
  it('is not given back when the owner took it out before the first collect', async () => {
    const files = diskOf({ settings: '{"since":"all"}' });
    await setUp(files, SET_UP);

    expect(await updateOf(files)).toBe(PLAIN);
  });

  it('counts as given only when the sync ended well and took every list', async () => {
    const [failed, other] = [diskOf({}), diskOf({})];
    await setUp(failed, SET_UP, 1);
    await setUp(other, ['--mailbox']);

    expect([failed, other].map((files) => Object.keys(files.written).includes(GIVEN))).toEqual([false, false]);
  });
});
