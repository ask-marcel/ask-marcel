import { describe, expect, it } from 'bun:test';
import type { Item } from '../domain/items.ts';
import { renderItemBook } from '../domain/items.ts';
import { runStamp } from '../domain/run-stamp.ts';
import { createClockFake } from '../test-helpers/clock-fake.ts';
import type { FilesFakeSeed } from '../test-helpers/files-fake.ts';
import { createFilesFake } from '../test-helpers/files-fake.ts';
import { createLoggerFake } from '../test-helpers/logger-fake.ts';
import { itemOf } from '../test-helpers/page-world.ts';
import { createStoreFake } from '../test-helpers/store-fake.ts';
import type { ChangesDeps, ChangesSummary } from './changes.ts';
import { createChanges } from './changes.ts';

// A run that finds no news keeps the plan. On a new day of the owner that plan is an old one, so the program looks at what is due.
const [HOME, STORE, COLLECT] = ['work/.marcel', 'work/.marcel/store', 'work/.marcel/collect.json'];
const [SNAPSHOT, INDEX] = [`${HOME}/state/messages-2026-12-01T07-55-00Z.jsonl`, `${STORE}/Mailbox/_meta/messages.jsonl`];
type World = {
  readonly now: string;
  // The start of each earlier run, and if it made a plan.
  readonly runs: ReadonlyArray<readonly [string, 'plan' | 'no plan']>;
  readonly items: ReadonlyArray<Item>;
  readonly zone?: string;
  readonly seed?: FilesFakeSeed;
  readonly deps?: Partial<ChangesDeps>;
};
type Told = { readonly summary: ChangesSummary | string; readonly digest: string; readonly kept: Readonly<Record<string, unknown>> };

const run = async ({ now, runs, items, zone, seed = {}, deps = {} }: World): Promise<Told> => {
  const names = runs.map(([start]) => runStamp(new Date(start)));
  const plans = runs.flatMap(([start, plan]) => (plan === 'plan' ? [[`${HOME}/runs/${runStamp(new Date(start))}/moves.json`, '[]'] as const] : []));
  const files = createFilesFake({
    ...seed,
    entries: { [`${HOME}/runs`]: ['notes', ...names].map((name) => ({ name, isFolder: true, modifiedAt: now })) },
    texts: {
      [COLLECT]: JSON.stringify({ ok: true, startedAt: now, endedAt: now, sources: [] }),
      [`${HOME}/state.json`]: JSON.stringify({ cursor: '2026-12-01T08:00:00.000Z', snapshot: 'state/messages-2026-12-01T07-55-00Z.jsonl' }),
      [`${HOME}/items.json`]: renderItemBook({ nextId: 99, items }),
      ...(zone !== undefined && { [`${HOME}/memory/profile.md`]: `- Time zone: ${zone}\n` }),
      ...Object.fromEntries(plans),
      ...seed.texts,
    },
  });
  const store = createStoreFake({ indexes: { [SNAPSHOT]: [], [INDEX]: [] } });
  const places = { home: HOME, storeFolder: STORE, workspace: 'work', marker: `${HOME}/store-sync.json`, plugins: [], accounted: [] };
  const result = await createChanges({ files, store, clock: createClockFake(now, 0), logger: createLoggerFake(), ...places, ...deps })(COLLECT);
  const folder = `${HOME}/runs/${runStamp(new Date(now))}`;
  return {
    summary: result.ok ? result.value : result.error.message,
    digest: files.written[`${folder}/digest.md`] ?? '',
    kept: JSON.parse(files.written[`${folder}/changes-summary.json`] ?? '{}'),
  };
};
const summaryOf = async (world: World): Promise<unknown> => {
  const { summary } = await run(world);
  return summary;
};
const TELLS = { nothingNew: false, news: 0, owner: 0 };

describe('a run with no news', () => {
  it('from Friday to Monday makes the plan of today, and names what is due', async () => {
    const items = [itemOf(1, { title: 'Send the offer', due: '2026-12-07' }), itemOf(2, { due: '2026-12-20' })];
    const told = await run({ now: '2026-12-07T07:00:00.000Z', runs: [['2026-12-04T07:00:00.000Z', 'plan']], items });

    expect(told.summary).toMatchObject({ ...TELLS, dueItems: [1] });
    expect(told.digest).toContain('- #1 Send the offer (due 2026-12-07)');
    expect(told.kept).toMatchObject({ needsPlan: true, dueItems: [1] });
  });

  it('stays short when nothing is due', async () => {
    const told = await run({ now: '2026-12-08T07:00:00.000Z', runs: [['2026-12-07T07:00:00.000Z', 'plan']], items: [itemOf(1, { due: '2026-12-10' }), itemOf(2, { due: null })] });

    expect(told.summary).toMatchObject({ nothingNew: true });
    expect(told.summary).not.toHaveProperty('dueItems');
    expect(told.digest).not.toContain('A new day');
    expect(told.kept).not.toHaveProperty('needsPlan');
  });

  it('stays short in a second run of the day, also after one more with no plan', async () => {
    const [items, monday] = [[itemOf(1, { due: '2026-12-07' })], '2026-12-07T07:00:00.000Z'];
    const second = await run({
      now: '2026-12-08T11:00:00.000Z',
      runs: [
        [monday, 'plan'],
        ['2026-12-08T07:00:00.000Z', 'plan'],
        ['2026-12-08T09:00:00.000Z', 'no plan'],
      ],
      items,
    });
    const notPlanned = await run({
      now: '2026-12-08T11:00:00.000Z',
      runs: [
        [monday, 'plan'],
        ['2026-12-08T07:00:00.000Z', 'no plan'],
      ],
      items,
    });

    expect(second.summary).toMatchObject({ nothingNew: true });
    expect(notPlanned.summary).toMatchObject({ ...TELLS, dueItems: [1] });
  });

  it('does not take a plan that stopped in the middle for the plan of today', async () => {
    const start = '2026-12-08T07:00:00.000Z';
    const folder = `${HOME}/runs/${runStamp(new Date(start))}`;
    const world = { now: '2026-12-08T11:00:00.000Z', runs: [[start, 'plan']] as const, items: [itemOf(1, { due: '2026-12-08' })] };
    const summary = { [`${folder}/changes-summary.json`]: JSON.stringify({ nothingNew: false, needsPlan: true }) };

    expect(await summaryOf({ ...world, seed: { texts: summary } })).toMatchObject({ ...TELLS, dueItems: [1] });
    expect(await summaryOf({ ...world, seed: { texts: { ...summary, [`${folder}/plan-made.json`]: '{}' } } })).toMatchObject({ nothingNew: true });
  });

  it('takes the day of the owner, not the one of UTC', async () => {
    const [items, zone] = [[itemOf(1, { due: '2026-12-08' })], 'Asia/Shanghai'];
    // 23:00 and 01:00 in Shanghai, one day in UTC. Then 07:30 and 08:30 there, two days in UTC.
    const night = { now: '2026-12-08T17:00:00.000Z', runs: [['2026-12-08T15:00:00.000Z', 'plan']] as const, items };
    const morning = { now: '2026-12-09T00:30:00.000Z', runs: [['2026-12-08T23:30:00.000Z', 'plan']] as const, items };

    expect(await summaryOf({ ...night, zone })).toMatchObject({ ...TELLS, dueItems: [1] });
    expect(await summaryOf({ ...night, deps: { computerZone: zone } })).toMatchObject(TELLS);
    expect(await summaryOf(night)).toMatchObject({ nothingNew: true });
    expect(await summaryOf({ ...morning, zone })).toMatchObject({ nothingNew: true });
    expect(await summaryOf(morning)).toMatchObject(TELLS);
  });

  it('with items that cannot be read says so, and never that nothing is new', async () => {
    const world = { now: '2026-12-08T07:00:00.000Z', runs: [], items: [] };

    for (const seed of [{ texts: { [`${HOME}/items.json`]: 'not json' } }, { failReadAt: [`${HOME}/items.json`] }]) {
      const told = await run({ ...world, seed });
      expect(told.summary).toMatchObject(TELLS);
      expect(told.summary).not.toHaveProperty('dueItems');
      expect(told.digest).toContain('the open work cannot be read: cannot read');
    }
  });
});
