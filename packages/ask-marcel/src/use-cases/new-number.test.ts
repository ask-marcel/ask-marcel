import { expect, it } from 'bun:test';
import { parseItemBook, renderItemBook } from '../domain/items.ts';
import { bookOf, HOME, WORK } from '../test-helpers/backup-world.ts';
import type { RestoreWorld } from '../test-helpers/restore-world.ts';
import { restoreWorld } from '../test-helpers/restore-world.ts';
import { createItemsDamaged } from './items-damaged.ts';
import type { Files } from './ports/files.ts';

// A damaged file can hold two different items with one number: then one gets a new number. When the last plan shows that number for
// other work, this work counts as known, and it never comes back.
const [ITEMS, PLAN] = [`${HOME}/items.json`, `${WORK}/ask-marcel-plan-2026-12-07.md`];
const ROWS = '## Waiting on others\n\n| #3 | 2026-12-07 | Kim | Work 3 |\n| #9 | 2026-12-07 | Kim | Work 9 |\n';

// The item as the program writes it, from "    {" to "    }".
const blockOf = (id: number, action: string): string => {
  const book = parseItemBook(bookOf([id, 'open', action]));
  const text = book.ok ? renderItemBook(book.value) : '';
  return text.slice(text.indexOf('    {'), text.lastIndexOf('    }') + '    }'.length);
};
const PIECES = [blockOf(1, 'Call'), blockOf(2, 'Read'), blockOf(1, 'Old piece')].join(',\n');
// The start of the file is gone, with the next number.
const DAMAGED = `${PIECES}\n  ]\n}\n`;

const stopped = (place: string): unknown => {
  const message = `the last plan cannot be read now: ${place} (the file is busy). Try again, or move this plan to another folder. Nothing is changed`;
  return { ok: false, error: { step: 'items', cause: 'plan-unread', message } };
};

const worldWith = (items: string, plan: string): RestoreWorld => restoreWorld({ texts: { [ITEMS]: items, [PLAN]: plan } });
const bookIn = ({ disk }: RestoreWorld): unknown => {
  const { nextId, items } = JSON.parse(disk.text(ITEMS) ?? '{}') as { readonly nextId: number; readonly items: ReadonlyArray<{ readonly id: number }> };
  return { nextId, ids: items.map(({ id }) => id) };
};

it('the new number of an item is over each number of the last plan, and the count of the lost items stays', async () => {
  const world = worldWith(DAMAGED, ROWS);
  const seen = { readable: { all: 3 }, lost: 0, lostAtLeast: true, renumbered: [{ was: 1, now: 10 }] };

  expect(await createItemsDamaged(world.deps)(false)).toMatchObject({ ok: true, value: { applied: false, ...seen } });
  expect(await createItemsDamaged(world.deps)(true)).toMatchObject({ ok: true, value: { applied: true, ...seen } });
  expect(bookIn(world)).toEqual({ nextId: 11, ids: [1, 2, 10] });
});

it('with a lower number in the plan, or with no item in it, the number comes from the file', async () => {
  for (const plan of ['## Waiting on others\n\n| #1 | 2026-12-07 | Kim | Work 1 |\n', '## Your notes\n\n#77\n']) {
    const world = worldWith(DAMAGED, plan);
    expect(await createItemsDamaged(world.deps)(true)).toMatchObject({ ok: true, value: { renumbered: [{ was: 1, now: 3 }] } });
    expect(bookIn(world)).toEqual({ nextId: 4, ids: [1, 2, 3] });
  }
  const higher = worldWith(`{\n  "nextId": 20,\n  "items": [\n${PIECES}\n`, ROWS);
  expect(await createItemsDamaged(higher.deps)(true)).toMatchObject({ ok: true, value: { lost: 17, renumbered: [{ was: 1, now: 20 }] } });
});

it('new work after a file with no double number is over the plan too', async () => {
  const world = worldWith(`${blockOf(1, 'Call')}\n  ]\n}\n`, ROWS);
  expect(await createItemsDamaged(world.deps)(true)).toMatchObject({ ok: true, value: { lost: 0, renumbered: [] } });
  expect(bookIn(world)).toEqual({ nextId: 10, ids: [1] });
});

it('with no plan, the number comes from the file', async () => {
  const world = worldWith(DAMAGED, ROWS);
  for (const path of [PLAN, `${WORK}/ask-marcel-plan-2026-11-30.md`]) world.disk.bytes.delete(path);

  expect(await createItemsDamaged(world.deps)(true)).toMatchObject({ ok: true, value: { renumbered: [{ was: 1, now: 3 }] } });
});

it('changes nothing while the last plan cannot be read: its numbers are not known', async () => {
  const world = worldWith(DAMAGED, ROWS);
  const { files } = world.deps;
  const busy = { ok: false, error: { kind: 'read-failed', path: '', message: 'the file is busy' } } as const;
  const before = new Map(world.disk.bytes);
  const startWith = async (change: Partial<Files>): Promise<unknown> => createItemsDamaged({ ...world.deps, files: { ...files, ...change } })(true);

  expect(await startWith({ readText: async (path) => (path === PLAN ? busy : files.readText(path)) })).toEqual(stopped(PLAN));
  expect(await startWith({ listFileNames: async () => busy })).toEqual(stopped(WORK));
  expect(world.disk.bytes).toEqual(before);
});
