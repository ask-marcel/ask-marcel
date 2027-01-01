import { describe, expect, it } from 'bun:test';
import { bookOf, HOME, WORK } from '../test-helpers/backup-world.ts';
import { createClockFake } from '../test-helpers/clock-fake.ts';
import type { FilesFakeSeed } from '../test-helpers/files-fake.ts';
import { createFilesFake } from '../test-helpers/files-fake.ts';
import { createLoggerFake } from '../test-helpers/logger-fake.ts';
import type { PlainDiskSeed } from '../test-helpers/plain-disk.ts';
import type { RestoreWorld } from '../test-helpers/restore-world.ts';
import { dataOn, restoreWorld } from '../test-helpers/restore-world.ts';
import type { Items } from './items.ts';
import { createItems } from './items.ts';
import { createItemsDamaged } from './items-damaged.ts';
import { createItemsGuarded, itemsFaultAt, lastListsAt, missingFaultAt } from './lost-items.ts';
import { createStoreFake } from '../test-helpers/store-fake.ts';
import { createTidy } from './tidy.ts';

const ITEMS = `${HOME}/items.json`;
const PLAN = `${WORK}/ask-marcel-plan-2026-12-07.md`;
const PLAN_TEXT =
  '# Plan\n\n## Monday 2026-12-07 (plan made 08:10)\n\nActions today:\n- #40 Read it\n\n## Waiting on others\n\n| Id | Chase on |\n|---|---|\n| #41 | Call - #99 now |\n\n## Your notes\n\n- #45123 the printer\n';
const RUN = '2026-12-07T08-00-00Z';
const listOf = (run: string): string => `${HOME}/runs/${run}/items-open.json`;
const LIST = listOf(RUN);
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
    const runs = { [listOf('2026-12-06T08-00-00Z')]: OPEN, [LIST]: OPEN, [listOf('2026-12-08T08-00-00Z')]: '{"items":[' };

    expect(await lastListsAt(goneWorld(runs).deps.files, HOME)).toEqual([{ run: RUN, file: LIST, at: '2026-12-07T08:00:00Z', text: OPEN }]);
  });

  it('takes a newer list that is empty as the last one: all was closed since the older list', async () => {
    const [day, file] = ['2026-12-08T08-00-00Z', listOf('2026-12-08T08-00-00Z')];
    const world = goneWorld({ [LIST]: OPEN, [file]: '{"items":[]}' });

    expect(await start(world, false)).toMatchObject({ damaged: gone(LIST), readable: { all: 0 }, lastList: { file, at: '2026-12-08T08:00:00Z' }, advice: 'keep' });
    const lists = await lastListsAt(world.deps.files, HOME);
    expect(lists.map(({ run }) => run)).toEqual([day, RUN]);
    expect(await start(world, true)).toMatchObject({ applied: true });
    expect(JSON.parse(world.disk.text(ITEMS) ?? '')).toEqual({ nextId: 4, items: [] });
  });

  it('goes only by folders with the name of a run', async () => {
    for (const name of ['test', `x${RUN}`, `${RUN}-old`]) {
      const world = goneWorld({ [listOf(name)]: OPEN });
      expect(await faultIn(world)).toBeUndefined();
    }
  });

  it('is no fault with a number in the notes of the owner, or in a text of the agent', async () => {
    const own = '## Need to know (2026-12-07)\n\n- #77 ticket\n\n## Orders\n\n| #78 | late |\n\n## Your notes\n\n- #45123 the printer\n\n## Waiting on others\n\n| #12 | x |\n';

    expect(await faultIn(goneWorld({ [PLAN]: own }))).toBeUndefined();
  });

  it('stops `items` with and without changes, which would begin a new list from number 1', async () => {
    const calls: string[] = [];
    const done = { file: ITEMS, changes: [], open: 0, items: [] };
    const answer = async (call: string): Promise<{ readonly ok: true; readonly value: typeof done }> => {
      calls.push(call);
      return { ok: true, value: done };
    };
    const guarded = ({ deps }: RestoreWorld): Items => createItemsGuarded({ files: deps.files, home: HOME, workspace: WORK }, { apply: answer, open: async () => answer('open') });
    const message = `${gone(PLAN)}. Nothing is changed. The way on: \`references/start-check.md\`, "The open work is damaged"`;
    const refused: unknown = { ok: false, error: { step: 'items', cause: 'items-missing', message } };

    const lost = guarded(goneWorld({ [PLAN]: PLAN_TEXT }));
    expect([await lost.open(), await lost.apply('ops.json')] as unknown).toEqual([refused, refused]);
    expect(calls).toEqual([]);
    const fresh = guarded(goneWorld());
    await fresh.open();
    await fresh.apply('ops.json');
    expect(calls).toEqual(['open', 'ops.json']);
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
    expect(await start(goneWorld({ [LIST]: OPEN }), false)).toMatchObject({ lastPlan: `${WORK}/ask-marcel-plan-2026-11-30.md` });
    const noPlan = goneWorld({ [LIST]: OPEN });
    noPlan.disk.bytes.delete(`${WORK}/ask-marcel-plan-2026-11-30.md`);
    expect(await start(noPlan, false)).toMatchObject({ lastPlan: null });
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

  // With open work in the last plan too, each command still says the folder, as `check` does.
  const withPlan = goneWorld({ [`${ITEMS}/a.txt`]: 'x', [PLAN]: PLAN_TEXT });
  expect(await faultIn(withPlan)).toBe(message);
  expect(await missingFaultAt({ files: withPlan.deps.files, home: HOME, workspace: WORK })).toBeUndefined();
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
