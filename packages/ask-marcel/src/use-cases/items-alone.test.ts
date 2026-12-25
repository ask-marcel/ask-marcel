import { describe, expect, it } from 'bun:test';
import { createClockFake } from '../test-helpers/clock-fake.ts';
import type { DiskFake, DiskFakeSeed } from '../test-helpers/disk-fake.ts';
import { createDiskFake } from '../test-helpers/disk-fake.ts';
import { createLoggerFake } from '../test-helpers/logger-fake.ts';
import { createProcessesFake } from '../test-helpers/processes-fake.ts';
import { createStoreFake } from '../test-helpers/store-fake.ts';
import type { AloneDeps } from './alone.ts';
import { createAlone } from './alone.ts';
import { correctTaskDays } from './correct-task-days.ts';
import type { Items } from './items.ts';
import { createItems, createItemsAlone } from './items.ts';

const NOW = '2026-12-08T02:00:00.000Z';
const HOME = 'C:/work/.marcel';
const STORE = `${HOME}/store`;
const BOOK = `${HOME}/items.json`;
const LOCK = `${HOME}/items.lock`;
const RUNS = `${STORE}/_runs`;
const ROWS = '2026-12-08T01-00-00.000Z/changes.jsonl';
const [ONE, TWO, THREE, GONE] = [100, 200, 300, 999];

const inputOf = (pid: number): string => `${HOME}/runs/input-${pid}.json`;
const add = (title: string, keys: Readonly<Record<string, string>> = {}): string => JSON.stringify({ operations: [{ op: 'add', kind: 'task', title, due: '2026-12-23', keys }] });
const INPUTS = { [inputOf(ONE)]: add('One'), [inputOf(TWO)]: add('Two'), [inputOf(THREE)]: add('Three') };
const MOVED = { source_kind: 'todo', key: 't1', kind: 'moved', what: [], path: 'To Do/Tasks/2026-12-24/Call.md', previous_path: 'To Do/Tasks/2026-12-23/Call.md' };

const diskWith = (seed: DiskFakeSeed = {}): DiskFake => createDiskFake({ ...seed, texts: { ...INPUTS, ...seed.texts } });
// Each read gives the other start its turn, as on a real disk.
const slow = ({ files }: DiskFake): DiskFake['files'] => ({
  ...files,
  readText: async (path) => {
    const text = await files.readText(path);
    await Bun.sleep(0);
    return text;
  },
});
const aloneOf = (disk: DiskFake, pid: number): AloneDeps => ({
  files: slow(disk),
  folders: disk.folders,
  processes: createProcessesFake({}, { running: [ONE, TWO, THREE] }),
  clock: createClockFake(NOW, 0),
  home: HOME,
  pid,
  name: 'items',
  step: 'items',
});
const itemsOf = (disk: DiskFake, pid: number): Items => {
  const items = createItems({ files: slow(disk), store: createStoreFake(), clock: createClockFake(NOW, 0), logger: createLoggerFake(), home: HOME, storeFolder: STORE });
  return createItemsAlone(createAlone(aloneOf(disk, pid)), items);
};
const bookOf = (disk: DiskFake): ReadonlyArray<{ readonly id: number; readonly title: string; readonly due: string }> => JSON.parse(disk.texts.get(BOOK) ?? '{"items":[]}').items;
const titlesOf = (disk: DiskFake): ReadonlyArray<string> => bookOf(disk).map(({ title }) => title);
const locksOf = (disk: DiskFake): ReadonlyArray<string> =>
  disk.texts
    .keys()
    .filter((path) => path.startsWith(LOCK))
    .toArray();
const lockOf = (pid: number): string => JSON.stringify({ pid, at: NOW });

describe('items at the same moment', () => {
  it('three starts lose no change, and each item has a number of its own', async () => {
    const disk = diskWith();

    const results = await Promise.all([ONE, TWO, THREE].map(async (pid) => itemsOf(disk, pid).apply(inputOf(pid))));

    expect(results.map(({ ok }) => ok)).toEqual([true, true, true]);
    expect(new Set(titlesOf(disk))).toEqual(new Set(['One', 'Two', 'Three']));
    expect(bookOf(disk).map(({ id }) => id)).toEqual([1, 2, 3]);
    expect(locksOf(disk)).toEqual([]);
  });

  it('the days that changes corrects and a new item of a helper agent both stay', async () => {
    const disk = diskWith({ texts: { [`${RUNS}/${ROWS}`]: JSON.stringify(MOVED), [inputOf(THREE)]: add('Call', { task: 't1' }) } });
    await itemsOf(disk, THREE).apply(inputOf(THREE));
    const store = createStoreFake({ files: [{ path: ROWS, modifiedAt: NOW }] });
    const days = { files: slow(disk), store, storeFolder: STORE, home: HOME, aloneOnItems: createAlone(aloneOf(disk, ONE)) };

    await Promise.all([correctTaskDays(days, 0), itemsOf(disk, TWO).apply(inputOf(TWO))]);

    expect(bookOf(disk)).toMatchObject([
      { title: 'Call', due: '2026-12-24' },
      { title: 'Two', due: '2026-12-23' },
    ]);
  });
});

describe('the lock of items', () => {
  it('the open items need no lock', async () => {
    const disk = diskWith({ texts: { [LOCK]: lockOf(TWO) } });

    expect(await itemsOf(disk, ONE).open()).toEqual({ ok: true, value: { file: BOOK, items: [] } });
    expect(disk.waits).toEqual([]);
  });

  it('a start that was killed holds nobody up', async () => {
    const disk = diskWith({ texts: { [LOCK]: lockOf(GONE) } });

    expect(await itemsOf(disk, ONE).apply(inputOf(ONE))).toMatchObject({ ok: true });
    expect(disk.waits).toEqual([]);
    expect(locksOf(disk)).toEqual([]);
  });

  it('a start that nobody can compare holds for ten minutes, and not longer', async () => {
    const disk = diskWith({ texts: { [LOCK]: JSON.stringify({ pid: TWO, at: '2026-12-08T01:50:00.000Z' }) } });

    expect(await itemsOf(disk, ONE).apply(inputOf(ONE))).toMatchObject({ ok: true });
    expect(disk.waits).toEqual([]);
  });

  it('a start that works for more than twenty seconds is named, and nothing changes', async () => {
    const disk = diskWith({ texts: { [LOCK]: lockOf(TWO) } });

    const result = await itemsOf(disk, ONE).apply(inputOf(ONE));

    const message = `another start of Ask Marcel works on this now (process ${TWO}). Nothing is changed. Start the same command again`;
    expect(result).toEqual({ ok: false, error: { step: 'items', cause: 'busy', message } });
    expect(disk.waits).toHaveLength(40);
    expect(disk.texts.has(BOOK)).toBe(false);
    expect(disk.texts.get(LOCK)).toBe(lockOf(TWO));
  });

  it('a lock that a kill cut a moment ago says how long to wait', async () => {
    const result = await itemsOf(diskWith({ texts: { [LOCK]: '' }, changedAt: { [LOCK]: NOW } }), ONE).apply(inputOf(ONE));

    const message = 'another start of Ask Marcel begins or ends now. Nothing is changed. Start the same command again in ten minutes';
    expect(result).toEqual({ ok: false, error: { step: 'items', cause: 'busy', message } });
  });

  it('works in a workspace with no folder yet', async () => {
    const input = 'C:/work/input.json';
    const disk = createDiskFake({ texts: { [input]: add('One') } });

    expect(await itemsOf(disk, ONE).apply(input)).toMatchObject({ ok: true });
    expect(disk.texts.keys().toArray()).toEqual([input, BOOK]);
  });

  it('a lock that cannot be made changes nothing and says why', async () => {
    const disk = diskWith({ fail: { claim: LOCK } });

    const message = `cannot make ${LOCK}: failed ${LOCK}. Nothing is changed`;
    expect(await itemsOf(disk, ONE).apply(inputOf(ONE))).toEqual({ ok: false, error: { step: 'items', cause: 'failed', message } });
    expect(disk.texts.has(BOOK)).toBe(false);
  });
});
