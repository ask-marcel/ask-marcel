import { expect, it } from 'bun:test';
import { bookOf, HOME, WORK } from '../test-helpers/backup-world.ts';
import type { RestoreWorld } from '../test-helpers/restore-world.ts';
import { restore, restoreWorld, zipOf } from '../test-helpers/restore-world.ts';
import { createItemsDamaged } from './items-damaged.ts';
import { itemsFaultAt, missingFaultAt } from './lost-items.ts';
import type { Files } from './ports/files.ts';

// New work never gets a number that the last plan, a list of a run, the damaged file or a backup still shows for other work.
const ITEMS = `${HOME}/items.json`;
const PLAN = `${WORK}/ask-marcel-plan-2026-12-07.md`;
const LIST = `${HOME}/runs/2026-12-07T08-00-00Z/items-open.json`;
const ROWS = '## Waiting on others\n\n| #9 | 2026-12-07 | Kim | Read it |\n';
const numberIn = ({ disk }: RestoreWorld): unknown => (JSON.parse(disk.text(ITEMS) ?? '{}') as { readonly nextId?: unknown }).nextId;
const worldWith = (items: string | undefined, texts: Readonly<Record<string, string | Uint8Array>>): RestoreWorld => {
  const world = restoreWorld({ texts });
  if (items === undefined) world.disk.bytes.delete(ITEMS);
  else world.disk.put(ITEMS, items);
  return world;
};
const afterRestore = async (items: string | undefined, texts: Readonly<Record<string, string>>): Promise<unknown> => {
  const world = worldWith(items, texts);
  expect(await restore(world)).toMatchObject({ applied: true });
  return numberIn(world);
};

it('after a restore in place of a file that is gone or damaged, the next number is over the plan and the lists', async () => {
  expect(await afterRestore(undefined, { [PLAN]: ROWS })).toBe(10);
  expect(await afterRestore(undefined, { [PLAN]: ROWS, [LIST]: bookOf([12, 'open', 'Call']) })).toBe(13);
  expect(await afterRestore('{"nextId": 20, "items": [', { [PLAN]: ROWS })).toBe(20);
});

it('with nothing higher, or with a good file here, the backup comes as it is', async () => {
  expect(await afterRestore(undefined, {})).toBe(2);
  expect(await afterRestore('{"nextId":30,"items":[]}', { [PLAN]: ROWS })).toBe(2);
});

it('a backup that is already higher than all that is known keeps its own number', async () => {
  expect(await afterRestore('{"nextId": ', {})).toBe(2);
});

it('after the readable items are kept, it is over the plan and over the newest backup', async () => {
  const zip = zipOf({ 'items.json': bookOf([1, 'open', 'Call'], [15, 'done', 'Read']) });
  const world = worldWith('{"nextId": ', { [PLAN]: ROWS });
  expect(await createItemsDamaged(world.deps)(true)).toMatchObject({ ok: true });
  expect(numberIn(world)).toBe(10);

  const withBackup = restoreWorld({ texts: { [PLAN]: ROWS, [ITEMS]: '{"nextId": ', [`${WORK}/backups/a.zip`]: zip } });
  expect(await createItemsDamaged(withBackup.deps)(true)).toMatchObject({ ok: true });
  expect(numberIn(withBackup)).toBe(16);
});

it('an item with a new number takes none that the newest backup or a list of a run shows', async () => {
  const [call, old, read] = [bookOf([1, 'open', 'Call']), bookOf([1, 'open', 'Old piece']), bookOf([15, 'done', 'Read'])].map((text) => JSON.parse(text).items[0] as unknown);
  const damaged = `${JSON.stringify({ nextId: 2, items: [call, old, { id: 'broken' }] })}\n`;
  const zip = zipOf({ 'items.json': `${JSON.stringify({ nextId: 16, items: [read] })}\n` });
  const withBackup = worldWith(damaged, { [PLAN]: ROWS, [`${WORK}/backups/a.zip`]: zip });

  expect(await createItemsDamaged(withBackup.deps)(false)).toMatchObject({ value: { lost: 1, renumbered: [{ was: 1, now: 16 }] } });
  expect(await createItemsDamaged(withBackup.deps)(true)).toMatchObject({ value: { lost: 1, renumbered: [{ was: 1, now: 16 }] } });
  expect(numberIn(withBackup)).toBe(17);
  const withList = worldWith(damaged, { [PLAN]: ROWS, [LIST]: bookOf([12, 'open', 'Call']) });
  expect(await createItemsDamaged(withList.deps)(true)).toMatchObject({ value: { renumbered: [{ was: 1, now: 13 }] } });
});

it('with no item file, a last plan that cannot be read stops the repair too', async () => {
  const world = worldWith(undefined, { [PLAN]: ROWS, [LIST]: bookOf([12, 'open', 'Call']) });
  const { files } = world.deps;
  const readText: typeof files.readText = async (path) => (path === PLAN ? { ok: false, error: { kind: 'read-failed', path, message: 'busy' } } : files.readText(path));

  expect(await createItemsDamaged({ ...world.deps, files: { ...files, readText } })(true)).toMatchObject({ ok: false, error: { cause: 'plan-unread' } });
  expect(world.disk.text(ITEMS)).toBeUndefined();
});

const withBusyPlan = ({ disk, deps }: RestoreWorld): RestoreWorld => {
  const { files } = deps;
  const readText: typeof files.readText = async (path) => (path === PLAN ? { ok: false, error: { kind: 'read-failed', path, message: 'busy' } } : files.readText(path));
  return { disk, deps: { ...deps, files: { ...files, readText } } };
};

it('a restore in place of a file that is gone stops too while the last plan cannot be read, and with a good file here it goes on', async () => {
  const lost = withBusyPlan(worldWith(undefined, { [PLAN]: ROWS }));
  const message = `the last plan cannot be read now: ${PLAN} (busy). Try again, or move this plan to another folder. Nothing is changed`;
  expect(await restore(lost)).toMatchObject({ cause: 'plan-unread', message });
  expect(lost.disk.text(ITEMS)).toBeUndefined();

  const good = withBusyPlan(worldWith('{"nextId":30,"items":[]}', { [PLAN]: ROWS }));
  expect(await restore(good)).toMatchObject({ applied: true });
});

it('new work after a file that is gone is over the newest backup', async () => {
  const world = worldWith(undefined, { [PLAN]: ROWS, [`${WORK}/backups/a.zip`]: zipOf({ 'items.json': bookOf([15, 'done', 'Read']) }) });

  expect(await createItemsDamaged(world.deps)(true)).toMatchObject({ ok: true });
  expect(numberIn(world)).toBe(16);
});

const busyFolder: Files['listFileNames'] = async (path) => ({ ok: false, error: { kind: 'read-failed', path, message: 'busy' } });
const noFolder: Files['listFileNames'] = async (path) => ({ ok: false, error: { kind: 'not-found', path, message: 'gone' } });
it('with no item file, a last plan that cannot be read is a fault for each command, and no plan is a new folder', async () => {
  const world = worldWith(undefined, { [PLAN]: ROWS });
  const { deps } = withBusyPlan(world);
  const message = `there is no file ${ITEMS}, and the last plan cannot be read now: ${PLAN} (busy). So nobody knows if this folder had open work. Try again, or move this plan to another folder`;

  expect(await itemsFaultAt(deps)).toBe(message);
  expect(await missingFaultAt(deps)).toMatchObject({ step: 'items', cause: 'items-missing' });
  expect(await itemsFaultAt({ ...deps, files: { ...deps.files, listFileNames: busyFolder } })).toContain(`cannot be read now: ${WORK} (busy)`);
  expect(await itemsFaultAt({ ...deps, files: { ...deps.files, listFileNames: noFolder } })).toBeUndefined();
});
