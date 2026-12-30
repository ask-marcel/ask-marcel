import { describe, expect, it } from 'bun:test';
import type { Kind, NewsWorld } from '../test-helpers/news-world.ts';
import { createNewsWorld } from '../test-helpers/news-world.ts';

// A background update brings new things into the copy at any moment. Whatever it does, the plans together must tell each thing.

const KINDS: ReadonlyArray<Kind> = ['mailbox', 'calendar', 'chats', 'site', 'team'];
const SMALL = '--keep-runs 30 --only mailbox,calendar,chats,todo --time-limit 8';
const COMPLETE = '--keep-runs 30';

const sorted = (all: ReadonlyArray<string>): ReadonlyArray<string> => all.toSorted((one, other) => one.localeCompare(other));
const oneOfEach = (world: NewsWorld): ReadonlyArray<string> => KINDS.map((kind) => world.come(kind).id);

// The same numbers in each run, so that a failure comes again.
const numbers = (seed: number): (() => number) => {
  const state = { now: seed };
  return () => {
    state.now = (state.now * 48_271) % 2_147_483_647;
    return state.now / 2_147_483_647;
  };
};

// Some things happen at Microsoft, and perhaps an update runs.
const happen = async (world: NewsWorld, next: () => number): Promise<void> => {
  const pick = <T>(all: ReadonlyArray<T>): T | undefined => all[Math.floor(next() * all.length)];
  for (let left = Math.floor(next() * 4); left > 0; left -= 1) {
    const item = pick(world.items);
    const what = next();
    if (item === undefined || what < 0.5) world.come(pick(KINDS) ?? 'chats', next() < 0.15 ? 60 : 0);
    else if (what < 0.7) world.edit(item);
    else if (what < 0.9) world.move(item);
    else world.remove(item);
  }
  world.wait(next() * 40);
  if (next() < 0.5) await (next() < 0.3 ? world.update(next() < 0.7) : world.tick(next() < 0.7));
};

// Items that change, move and leave between two plans, with updates in the background or without.
const changing = async (world: NewsWorld, isInBackground: boolean): Promise<ReadonlyArray<string>> => {
  const itemsOf = (ids: ReadonlyArray<string>): NewsWorld['items'] => world.items.filter(({ id }) => ids.includes(id));
  const [edited, moved, removed] = [itemsOf(oneOfEach(world)), itemsOf(oneOfEach(world)), itemsOf(oneOfEach(world))];
  await world.plan({}, true);
  for (const item of edited) world.edit(item);
  if (isInBackground) await world.tick(true);
  for (const item of moved) world.move(item);
  if (isInBackground) await world.tick(false);
  for (const item of removed) world.remove(item);
  const { news } = await world.plan({}, true);
  return sorted(news);
};

describe('the news of a plan, with updates in the background', () => {
  it('a plan after some background updates tells each thing one time, and asks only for mail, calendar, chats and tasks', async () => {
    const world = await createNewsWorld();
    const early = oneOfEach(world);
    await world.tick(true);
    const later = oneOfEach(world);
    await world.tick(false);
    world.wait(45);
    const last = oneOfEach(world);

    const first = await world.plan();

    const fresh = last.filter((id) => !/^(?:site|team)/.test(id));
    expect(sorted(first.news)).toEqual(sorted([...early, ...later, ...fresh, 'ticket 2.md']));
    expect(world.updates.at(-1)).toBe(SMALL);
    // The rest of the last ones comes with the next complete update.
    await world.tick(false);
    const second = await world.plan();
    expect(sorted(second.news)).toEqual(sorted([...last.filter((id) => !fresh.includes(id)), 'ticket 3.md']));
    expect(world.untold()).toEqual([]);
    expect(world.repeated()).toBe(0);
  });

  it('a changed, a moved and a deleted item come as they do with no background', async () => {
    const [with_, without] = [await createNewsWorld(), await createNewsWorld()];
    const [heard, expected] = [await changing(with_, true), await changing(without, false)];

    expect(heard).toEqual(expected);
    // The five changed ones, the moved and the removed mail, and the ticket.
    expect(heard).toHaveLength(8);
    expect(with_.untold()).toEqual([]);
  });

  it('what the size limit takes from the copy is never told as deleted by the owner', async () => {
    const world = await createNewsWorld({ hasPrune: true });
    const old = world.come('mailbox', 29);
    await world.plan();
    world.wait(2 * 24 * 60);
    await world.tick(false);

    const { news } = await world.plan();

    expect(news).toEqual(['ticket 3.md']);
    expect(news).not.toContain(old.id);
    expect(world.untold()).toEqual([]);
  });

  it('a complete update while the plan is made loses nothing: the next plan tells what came after the first one looked', async () => {
    const world = await createNewsWorld();
    const early = oneOfEach(world);
    const late: string[] = [];

    const first = await world.plan({
      afterCollect: async () => {
        late.push(...oneOfEach(world));
        await world.update(false);
      },
      afterChanges: async () => {
        late.push(...oneOfEach(world));
        await world.update(false);
      },
    });
    const second = await world.plan();

    expect(early.filter((id) => !first.news.includes(id))).toEqual([]);
    expect(late.filter((id) => ![...first.news, ...second.news].includes(id))).toEqual([]);
    expect(world.untold()).toEqual([]);
  });

  it('a note that another update writes at the end of the collect, and puts in its place after the plan looked, comes with the next plan', async () => {
    const world = await createNewsWorld();
    const item = world.come('site');
    const other: { finish: () => Promise<void> } = { finish: async () => {} };
    world.wait(30);

    const first = await world.plan({
      // The fetch of the plan brought the note already, so a new edit is what the other update writes.
      whilePluginRuns: async () => {
        world.edit(item);
        other.finish = await world.halfUpdate();
      },
      afterChanges: async () => other.finish(),
    });

    expect(first.isClosed).toBe(true);
    expect(world.untold()).toEqual([item.id]);
    const second = await world.plan();
    expect(second.news).toContain(item.id);
    expect(world.untold()).toEqual([]);
  });

  it('a background update steps aside from the collect of a plan to its close', async () => {
    const world = await createNewsWorld();
    const ticks: boolean[] = [];
    const tick = async (): Promise<void> => {
      ticks.push(await world.tick(true));
    };

    await world.plan({ whilePluginRuns: tick, afterCollect: tick, afterChanges: tick });

    expect(ticks).toEqual([false, false, false]);
    expect(await world.tick(true)).toBe(true);
  });

  it('a plan whose update fails keeps the news of the background for the next one', async () => {
    const world = await createNewsWorld();
    const early = oneOfEach(world);
    await world.tick(false);
    world.failNext(1);
    const failed = await world.plan();
    world.failNext(0);

    const good = await world.plan();

    expect(failed.isClosed).toBe(false);
    expect(early.filter((id) => !good.news.includes(id))).toEqual([]);
    expect(world.untold()).toEqual([]);
  });

  it('nothing is lost in many weeks of random news, updates and plans', async () => {
    for (const seed of [7, 21, 1234, 99_991]) {
      const [world, next] = [await createNewsWorld({ hasPrune: seed % 2 === 0 }), numbers(seed)];
      const some = async (): Promise<void> => happen(world, next);
      for (let plans = 0; plans < 60; plans += 1) {
        await some();
        await some();
        world.failNext(next() < 0.1 ? 1 : 0);
        await world.plan({ whilePluginRuns: some, afterCollect: some, afterChanges: some }, next() < 0.1);
      }
      world.failNext(0);
      await world.plan({}, true);

      expect({ seed, untold: world.untold() }).toEqual({ seed, untold: [] });
      expect(world.updates).toContain(SMALL);
      expect(world.updates).toContain(COMPLETE);
    }
  });
});
