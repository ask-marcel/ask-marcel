import { describe, expect, it } from 'bun:test';
import { bookOf, HOME, WORK } from '../test-helpers/backup-world.ts';
import type { RestoreWorld } from '../test-helpers/restore-world.ts';
import { restoreWorld, zipOf } from '../test-helpers/restore-world.ts';
import type { DamagedShown } from './items-damaged.ts';
import { createItemsDamaged } from './items-damaged.ts';

// The damaged file has two whole items, 1 and 2. Its last change: 1 January 2026, as the disk of the tests says it.
const [ITEMS, ZIP] = [`${HOME}/items.json`, `${WORK}/backups/a.zip`];
const CHANGED = '2026-01-01T00:00:00.000Z';
const TWO = JSON.parse(bookOf([1, 'open', 'Send the offer'], [2, 'done', 'Call Contoso'])) as { readonly items: ReadonlyArray<object> };
const DAMAGED = JSON.stringify({ nextId: 'x', items: TWO.items });

type Change = (world: RestoreWorld) => RestoreWorld;
const lookWith = async (items: unknown, at: string, change: Change): Promise<Partial<DamagedShown>> => {
  const zip = zipOf({ 'items.json': JSON.stringify({ nextId: 9, items }) }, { at: new Date(at) });
  const { deps } = change(restoreWorld({ texts: { [ITEMS]: DAMAGED, [ZIP]: zip } }));
  const shown = await createItemsDamaged(deps)(false);
  return shown.ok && 'advice' in shown.value ? shown.value : {};
};
const adviceWith = async (items: unknown, at = CHANGED, change: Change = (world) => world): Promise<unknown> => {
  const { advice, backup } = await lookWith(items, at, change);
  return [advice, backup?.file];
};
const shownWith = async (items: unknown, at: string, change: Change): Promise<unknown> => {
  const { advice, newerPlan } = await lookWith(items, at, change);
  return { advice, ...(newerPlan !== undefined && { newerPlan }) };
};
const NO_TIME = { ok: false, error: { kind: 'failed', message: 'x' } } as const;
const modifiedAt: RestoreWorld['deps']['folders']['modifiedAt'] = async () => NO_TIME;
const nothingLeft = (world: RestoreWorld): RestoreWorld => {
  world.disk.put(ITEMS, '');
  return world;
};
const noTime = (world: RestoreWorld): RestoreWorld => {
  return { ...world, deps: { ...world.deps, folders: { ...world.deps.folders, modifiedAt } } };
};
const without = (world: RestoreWorld): RestoreWorld => {
  world.disk.bytes.delete(ITEMS);
  world.disk.put(`${HOME}/runs/2026-12-07T08-00-00Z/items-open.json`, DAMAGED);
  return world;
};
const onlyPlan = (world: RestoreWorld): RestoreWorld => {
  world.disk.bytes.delete(ITEMS);
  world.disk.put(`${WORK}/ask-marcel-plan-2026-12-07.md`, '## Waiting on others\n\n| #4 | 2026-12-07 | Kim | Read it |\n');
  return world;
};

describe('the choice to recommend for a damaged file', () => {
  it('is the backup when it has each readable item, or more, and nothing was written after it', async () => {
    const three = [...TWO.items, { ...TWO.items[0], id: 3 }];

    for (const items of [TWO.items, three]) expect(await adviceWith(items)).toEqual(['backup', ZIP]);
  });

  it('is to keep what can be read when the backup is older, or has less, or an older form of an item', async () => {
    const older = TWO.items.map((item) => ({ ...item, updated: '2026-12-06T09:00:00.000Z' }));

    expect(await adviceWith(TWO.items, '2025-12-31T23:59:00.000Z')).toEqual(['keep', ZIP]);
    for (const items of [TWO.items.slice(0, 1), older]) expect(await adviceWith(items)).toEqual(['keep', ZIP]);
  });

  it('is to keep it when the last change of the file is not known, and without a backup', async () => {
    expect(await adviceWith(TWO.items, CHANGED, noTime)).toEqual(['keep', ZIP]);
    expect(await adviceWith([])).toEqual(['keep', undefined]);
  });

  it('is a backup of any age when nothing can be read, and never one without an item', async () => {
    expect(await adviceWith(TWO.items, '2024-03-01T08:00:00.000Z', nothingLeft)).toEqual(['backup', ZIP]);
    expect(await adviceWith([], CHANGED, nothingLeft)).toEqual(['keep', undefined]);
  });

  it('for a missing file, goes by the day of the last list, and is the backup when there is no list', async () => {
    expect(await adviceWith(TWO.items, '2026-12-07T08:00:00.000Z', without)).toEqual(['backup', ZIP]);
    expect(await adviceWith(TWO.items, '2026-12-07T07:59:00.000Z', without)).toEqual(['keep', ZIP]);
    expect(await adviceWith(TWO.items, CHANGED, onlyPlan)).toEqual(['backup', ZIP]);
  });

  it('is never a backup that is older than the last plan, or a plan of an unknown time, when something can be read', async () => {
    const plan = `${WORK}/ask-marcel-plan-2026-12-07.md`;
    const withPlanAt = (world: RestoreWorld, at: string | undefined): RestoreWorld => {
      without(world).disk.put(plan, '# Plan\n');
      const planTime: typeof modifiedAt = async (path) => (path === plan && at !== undefined ? { ok: true, value: at } : NO_TIME);
      return { ...world, deps: { ...world.deps, folders: { ...world.deps.folders, modifiedAt: planTime } } };
    };
    const made = '2026-12-07T09:00:00.000Z';

    expect(await shownWith(TWO.items, made, (world) => withPlanAt(world, made))).toEqual({ advice: 'backup' });
    for (const at of ['2026-12-07T09:00:01.000Z', undefined])
      expect(await shownWith(TWO.items, made, (world) => withPlanAt(world, at))).toEqual({ advice: 'keep', newerPlan: plan });
  });

  it('names the newer plan also when nothing can be read and the backup stands first', async () => {
    expect(await shownWith(TWO.items, '2024-03-01T08:00:00.000Z', onlyPlan)).toEqual({ advice: 'backup', newerPlan: `${WORK}/ask-marcel-plan-2026-12-07.md` });
  });
});
