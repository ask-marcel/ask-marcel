import { expect, it } from 'bun:test';
import type { Item, Kind, NewsWorld } from '../test-helpers/news-world.ts';
import { createNewsWorld } from '../test-helpers/news-world.ts';

// The real start of the background update, the real collect and the real plan steps, with a small Microsoft 365.
const KINDS: ReadonlyArray<Kind> = ['mailbox', 'calendar', 'chats', 'site', 'team'];
const [SMALL, COMPLETE] = ['--keep-runs 30 --only mailbox,calendar,chats,todo --time-limit 8', '--keep-runs 30'];

it('a day of starts, one each half hour: four small updates for each complete one, and a plan then needs only the small one', async () => {
  const world = await createNewsWorld();
  const before = world.updates.length;
  const kinds: Array<string | undefined> = [];
  for (let starts = 0; starts < 9; starts += 1) {
    world.wait(30);
    const { kind } = await world.start();
    kinds.push(kind);
  }

  expect(kinds).toEqual(['small', 'small', 'small', 'complete', 'small', 'small', 'small', 'complete', 'small']);
  expect(world.updates.slice(before)).toEqual(kinds.map((kind) => (kind === 'small' ? SMALL : COMPLETE)));
  await world.plan();
  expect(world.updates.at(-1)).toBe(SMALL);
});

it('steps aside while a plan is made, and starts no plugin', async () => {
  const world = await createNewsWorld();
  const results: string[] = [];
  const start = async (): Promise<void> => {
    const { result } = await world.start();
    results.push(result);
  };
  await world.plan({ whilePluginRuns: start, afterCollect: start, afterChanges: start });
  await start();
  const { news } = await world.plan();

  expect(results).toEqual(['plan-open', 'plan-open', 'plan-open', 'done']);
  // One ticket for each plan: the background made none.
  expect(news).toEqual(['ticket 3.md']);
});

const itemAt = (world: NewsWorld, turn: number): Item => world.items[turn % world.items.length] ?? world.come('chats');
const happen = (world: NewsWorld, turn: number): void => {
  world.come(KINDS[turn % KINDS.length] ?? 'chats');
  if (turn % 3 === 0) world.edit(itemAt(world, turn));
  if (turn % 7 === 0) world.move(itemAt(world, turn * 5));
  if (turn % 11 === 0) world.remove(itemAt(world, turn * 3));
  world.wait(turn % 16 === 0 ? 900 : 30);
};

it('loses no news in some weeks of starts, failures, a sleeping computer and plans', async () => {
  const world = await createNewsWorld({ hasPrune: true });
  const start = async (): Promise<void> => {
    await world.start();
  };
  for (let turn = 1; turn <= 300; turn += 1) {
    happen(world, turn);
    world.failNext(turn % 9 === 0 ? 1 : 0);
    await start();
    world.failNext(0);
    if (turn % 13 === 0) await world.plan({ afterCollect: start });
  }
  await world.plan({}, true);

  expect(world.untold()).toEqual([]);
});
