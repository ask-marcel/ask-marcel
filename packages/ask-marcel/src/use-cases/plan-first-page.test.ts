import { describe, expect, it } from 'bun:test';
import type { Item } from '../domain/items.ts';
import { createClockFake } from '../test-helpers/clock-fake.ts';
import type { FilesFake } from '../test-helpers/files-fake.ts';
import { createFilesFake } from '../test-helpers/files-fake.ts';
import { createLoggerFake } from '../test-helpers/logger-fake.ts';
import { itemOf, manyItems } from '../test-helpers/page-world.ts';
import { createStoreFake } from '../test-helpers/store-fake.ts';
import { createPlan } from './plan.ts';

const [WORK, HOME, STORE] = ['work', 'work/.marcel', 'store'];
const RUN = `${HOME}/runs/2026-12-08T01-55-00Z`;
const PLAN = `${WORK}/ask-marcel-plan-2026-12-07.md`;
const TEXTS = `${WORK}/teams-texts-2026-12-08.md`;
const COLLECT = { ok: true, startedAt: '2026-12-08T01:55:00.000Z', endedAt: '2026-12-08T01:58:00.000Z', storeBusy: false, sources: [], agentPlugins: [] };

type World = {
  readonly now?: string;
  readonly items?: ReadonlyArray<Item>;
  readonly text?: unknown;
  readonly texts?: Readonly<Record<string, string>>;
  readonly folders?: Readonly<Record<string, ReadonlyArray<string>>>;
};
type Ran = { readonly result: Awaited<ReturnType<ReturnType<typeof createPlan>>>; readonly files: FilesFake };

const run = async ({ now = '2026-12-08T02:00:00.000Z', items = manyItems(240), text = {}, texts = {}, folders = { [WORK]: [] } }: World = {}): Promise<Ran> => {
  const seed = {
    [`${RUN}/collect.json`]: JSON.stringify(COLLECT),
    [`${RUN}/plan-text.json`]: JSON.stringify(text),
    [`${HOME}/items.json`]: JSON.stringify({ nextId: 9999, items }),
  };
  const missing = [TEXTS].filter((path) => texts[path] === undefined);
  const files = createFilesFake({ folders, missing, texts: { ...seed, ...texts } });
  const places = { workspace: WORK, home: HOME, store: STORE };
  const plan = createPlan({
    files,
    reader: createStoreFake({}),
    clock: createClockFake(now, 0),
    logger: createLoggerFake(),
    ...places,
    version: '0.1.0',
    computerZone: 'Asia/Singapore',
  });
  return { result: await plan(`${RUN}/collect.json`, `${RUN}/plan-text.json`), files };
};
const planOf = ({ files }: Ran): string => files.written[PLAN] ?? '';

const block = (day: string): unknown => ({ start: `${day}T02:00:00Z`, end: `${day}T03:00:00Z`, type: 'Prep', text: 'read the offer' });

describe('the plan command with many items', () => {
  it('writes the first page, and says in its answer who chose the rows', async () => {
    const byDate = await run();
    const items = [itemOf(1), ...manyItems(60).map((item): Item => ({ ...item, id: item.id + 100, kind: 'task', due: null }))];
    const chosen = await run({ items, text: { firstPage: { now: [{ id: 1, text: 'Call the bank' }] } } });

    expect(byDate.result).toMatchObject({ ok: true, value: { open: 240, firstPage: 'by date' } });
    expect(planOf(byDate)).toStartWith('# Plan, Tuesday 2026-12-08\n');
    expect(chosen.result).toMatchObject({ value: { firstPage: 'chosen' } });
    expect(planOf(chosen)).toContain('| #1 | Call the bank |  |');
  });

  it('with few items the answer has no word of a first page', async () => {
    const { result } = await run({ items: [itemOf(1)], text: { firstPage: { now: [{ id: 1 }] } } });

    expect(result).not.toHaveProperty('value.firstPage');
    expect(result).toHaveProperty('ok', true);
  });

  it('a page that is not right is refused before a file changes', async () => {
    const { result, files } = await run({ text: { firstPage: { now: [{ id: 5555 }] } } });

    expect(result).toMatchObject({ ok: false, error: { step: 'plan', cause: 'invalid-text' } });
    expect(JSON.stringify(result)).toContain(`cannot read the plan text in ${RUN}/plan-text.json: firstPage: #5555 is no item`);
    expect(files.written).toEqual({});
  });

  it('a block of another week is refused also with a chosen page, and a block of a later day stands in the annex', async () => {
    const items = [itemOf(1), ...manyItems(60).map((item): Item => ({ ...item, id: item.id + 100, kind: 'task', due: null }))];
    const firstPage = { now: [{ id: 1, text: 'Call the bank' }] };
    const refused = await run({ items, text: { firstPage, rows: [block('2026-12-15')] } });
    const taken = await run({ items, text: { firstPage, rows: [block('2026-12-09')] } });

    expect(refused.result).toMatchObject({ ok: false, error: { cause: 'invalid-text' } });
    expect(refused.files.written).toEqual({});
    expect(taken.result).toMatchObject({ value: { firstPage: 'chosen' } });
    expect(planOf(taken).split('\n# Annex\n', 2)[1]).toContain('read the offer');
  });

  it('links the texts for Teams of today only when that file is there', async () => {
    const link = '[teams-texts-2026-12-08.md](teams-texts-2026-12-08.md)';

    expect(planOf(await run({ texts: { [TEXTS]: 'x' } }))).toContain(link);
    expect(planOf(await run({ texts: { [`${WORK}/teams-texts-2026-12-07.md`]: 'x' } }))).not.toContain('teams-texts');
  });

  it('the next day keeps the day before and the notes, and names no part of the page as left out', async () => {
    const first = `${planOf(await run())}\nCall the bank.\n`;
    const next = await run({ now: '2026-12-09T02:00:00.000Z', texts: { [PLAN]: first } });
    const plan = planOf(next);

    expect(next.result).not.toHaveProperty('value.leftOut');
    expect(plan).toStartWith('# Plan, Wednesday 2026-12-09\n');
    expect(plan.match(/^## (?:Tues|Wednes)day .*$/gm)).toEqual(['## Tuesday 2026-12-08 (plan made 10:00)', '## Wednesday 2026-12-09 (plan made 10:00)']);
    expect(plan).toContain('\nCall the bank.\n');
    expect(plan.match(/^# Annex$/gm)).toHaveLength(1);
  });

  it('a new week starts from the form of the week before', async () => {
    const items = manyItems(25);
    const now = '2026-12-14T02:00:00.000Z';
    const folders = { [WORK]: ['ask-marcel-plan-2026-12-07.md'] };
    const alone = await run({ items, now });
    const after = await run({ items, now, folders, texts: { [PLAN]: planOf(await run()) } });

    expect(alone.result).not.toHaveProperty('value.firstPage');
    expect(after.result).toHaveProperty('value.firstPage', 'by date');
    expect(after.result).not.toHaveProperty('value.leftOut');
  });
});
