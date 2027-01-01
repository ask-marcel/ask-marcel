import { describe, expect, it } from 'bun:test';
import { bookOf, HOME, WORK } from '../test-helpers/backup-world.ts';
import { createClockFake } from '../test-helpers/clock-fake.ts';
import type { FilesFakeSeed } from '../test-helpers/files-fake.ts';
import { createFilesFake } from '../test-helpers/files-fake.ts';
import { createLoggerFake } from '../test-helpers/logger-fake.ts';
import type { PlainDiskSeed } from '../test-helpers/plain-disk.ts';
import type { RestoreWorld } from '../test-helpers/restore-world.ts';
import { dataOn, restoreWorld } from '../test-helpers/restore-world.ts';
import { createItems } from './items.ts';
import { createItemsDamaged } from './items-damaged.ts';
import { itemsFaultAt, lastListAt } from './lost-items.ts';
import { createStoreFake } from '../test-helpers/store-fake.ts';
import { createTidy } from './tidy.ts';

const ITEMS = `${HOME}/items.json`;
const PLAN = `${WORK}/ask-marcel-plan-2026-12-07.md`;
const PLAN_TEXT = '# Plan\n\n| Id | Do |\n|---|---|\n| #41 | Call - #99 now |\n\n- #40 Read it\n';
const RUN = '2026-12-07T08-00-00Z';
const LIST = `${HOME}/runs/${RUN}/items-open.json`;
const OPEN = bookOf([1, 'open', 'Send the offer'], [3, 'open', 'Read the contract']);

// The work folder of a backup, with no item file.
const goneWorld = (texts: PlainDiskSeed['texts'] = {}): RestoreWorld => {
  const world = restoreWorld();
  for (const path of [ITEMS, PLAN]) world.disk.bytes.delete(path);
  for (const [path, text] of Object.entries(texts)) world.disk.put(path, String(text));
  return world;
};
const faultIn = async ({ deps }: RestoreWorld): Promise<string | undefined> => itemsFaultAt({ files: deps.files, home: HOME, workspace: WORK });
const start = async ({ deps }: RestoreWorld, apply: boolean): Promise<unknown> => {
  const done = await createItemsDamaged(deps)(apply);
  return done.ok ? done.value : done.error;
};
const gone = (seen: string): string => `there is no file ${ITEMS}, but this folder had open work: ${seen}`;

describe('a work folder with no item file', () => {
  it('has a fault when the last plan has a row with a number, or a run has a list with an item', async () => {
    expect(await faultIn(goneWorld({ [PLAN]: PLAN_TEXT }))).toBe(gone(PLAN));
    expect(await faultIn(goneWorld({ [LIST]: OPEN }))).toBe(gone(LIST));
    expect(await faultIn(goneWorld({ [LIST]: OPEN, [PLAN]: PLAN_TEXT }))).toBe(gone(PLAN));
  });

  it('is a new one, or one that never had open work, when nothing tells of an item', async () => {
    expect(await faultIn(goneWorld())).toBeUndefined();
    expect(await faultIn(goneWorld({ [PLAN]: '# Plan\n\nNothing is due today. See #4.\n', [LIST]: '{"items":[]}', [`${HOME}/runs/a/notes.md`]: 'x' }))).toBeUndefined();
    expect(await faultIn(goneWorld({ [PLAN]: PLAN_TEXT, [ITEMS]: '{"nextId":1,"items":[]}' }))).toBeUndefined();
  });

  it('with no folder of the plans known, goes by the lists of the runs', async () => {
    const { deps } = goneWorld({ [PLAN]: PLAN_TEXT });

    expect(await itemsFaultAt({ files: deps.files, home: HOME })).toBeUndefined();
  });

  it('takes the newest list that has an item', async () => {
    const runs = { [`${HOME}/runs/2026-12-06T08-00-00Z/items-open.json`]: OPEN, [LIST]: OPEN, [`${HOME}/runs/2026-12-08T08-00-00Z/items-open.json`]: '{"items":[' };

    expect(await lastListAt(goneWorld(runs).deps.files, HOME)).toEqual({ run: RUN, file: LIST, at: '2026-12-07T08:00:00Z', text: OPEN });
  });
});

describe('items --damaged with no item file', () => {
  const readable = { all: 2, open: 2 };

  it('shows the list of the last run, and changes nothing', async () => {
    const world = goneWorld({ [LIST]: OPEN, [PLAN]: PLAN_TEXT });
    const before = dataOn(world.disk);

    expect(await start(world, false)).toMatchObject({
      applied: false,
      damaged: gone(PLAN),
      readable,
      lost: 0,
      lostAtLeast: true,
      lastList: { file: LIST, at: '2026-12-07T08:00:00Z' },
      lastPlan: PLAN,
    });
    expect(dataOn(world.disk)).toEqual(before);
    expect(await start(goneWorld({ [LIST]: OPEN }), false)).toMatchObject({ lastPlan: null });
  });

  it('puts that list back after the yes, with no number of the last plan for new work, and asks for the look back', async () => {
    const world = goneWorld({ [LIST]: OPEN, [PLAN]: PLAN_TEXT });

    expect(await start(world, true)).toMatchObject({ applied: true, readable, kept: null, lookBack: true });
    expect(JSON.parse(world.disk.text(ITEMS) ?? '')).toMatchObject({ nextId: 42, items: [{ id: 1 }, { id: 3 }] });
    expect(JSON.parse(world.disk.text(`${HOME}/look-back.json`) ?? '')).toEqual({ at: '2026-12-08T07:15:00.000Z', kept: '' });
    expect(await faultIn(world)).toBeUndefined();
  });

  it('starts with an empty list when only a plan tells of the work', async () => {
    const world = goneWorld({ [PLAN]: PLAN_TEXT });

    expect(await start(world, true)).toMatchObject({ readable: { all: 0, open: 0 }, lastList: null });
    expect(JSON.parse(world.disk.text(ITEMS) ?? '')).toEqual({ nextId: 42, items: [] });
  });

  it('leaves no mark when the list cannot be written', async () => {
    const world = goneWorld({ [LIST]: OPEN });
    const writeText: RestoreWorld['deps']['files']['writeText'] = async (path, text) =>
      path === ITEMS ? { ok: false, error: { kind: 'write-failed', path, message: 'ENOSPC' } } : world.deps.files.writeText(path, text);

    expect(await start({ ...world, deps: { ...world.deps, files: { ...world.deps.files, writeText } } }, true)).toMatchObject({ cause: 'disk-full' });
    expect(world.disk.text(`${HOME}/look-back.json`)).toBeUndefined();
  });
});

it('a folder in the place of the item file stops each command in plain words', async () => {
  const world = goneWorld({ [`${ITEMS}/a.txt`]: 'x', 'ops.json': '{"operations":[]}' });
  const { files, clock, logger } = world.deps;
  const items = createItems({ files, clock, logger, home: HOME, store: createStoreFake(), storeFolder: `${HOME}/store` });
  const message = `${ITEMS} is a folder, and the open work must be a file: move this folder to another place`;

  expect(await faultIn(world)).toBe(message);
  expect(await items.open()).toEqual({ ok: false, error: { step: 'items', cause: 'not-a-file', message } });
  expect(await items.apply('ops.json')).toMatchObject({ ok: false, error: { message } });
});

describe('tidy', () => {
  const OLD = '2026-11-01T08-00-00Z';
  const LISTS = { [LIST]: OPEN };
  const deletedWith = async (items: string | undefined, lists: FilesFakeSeed['texts'] = LISTS): Promise<ReadonlyArray<string>> => {
    const runs = [RUN, OLD].map((name) => ({ name, isFolder: true, modifiedAt: '' }));
    const files = createFilesFake({ texts: { ...lists, ...(items !== undefined && { [ITEMS]: items }) }, entries: { [`${HOME}/runs`]: runs } });
    const done = await createTidy({ files, clock: createClockFake('2026-12-20T08:00:00Z', 0), logger: createLoggerFake(), home: HOME })([], { deleteArchives: false });
    return done.ok ? done.value.deleted : [done.error.message];
  };

  it('keeps the run with the last list while the item file is missing or damaged, and deletes it after that', async () => {
    expect(await deletedWith(undefined)).toEqual([`runs/${OLD}`]);
    expect(await deletedWith('{"nextId":')).toEqual([`runs/${OLD}`]);
    expect(await deletedWith('{"nextId":1,"items":[]}')).toEqual([`runs/${RUN}`, `runs/${OLD}`]);
    expect(await deletedWith(undefined, {})).toEqual([`runs/${RUN}`, `runs/${OLD}`]);
  });
});
