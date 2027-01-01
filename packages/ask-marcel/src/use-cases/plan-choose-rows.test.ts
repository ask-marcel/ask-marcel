import { expect, it } from 'bun:test';
import type { Item } from '../domain/items.ts';
import { createClockFake } from '../test-helpers/clock-fake.ts';
import { createFilesFake } from '../test-helpers/files-fake.ts';
import { createLoggerFake } from '../test-helpers/logger-fake.ts';
import { itemOf, manyItems } from '../test-helpers/page-world.ts';
import { createStoreFake } from '../test-helpers/store-fake.ts';
import { renderPlan } from '../presenter/render-plan.ts';
import { createPlan } from './plan.ts';

const RUN = 'work/.marcel/runs/2026-12-08T01-55-00Z';
const COLLECT = { ok: true, startedAt: '2026-12-08T01:55:00.000Z', endedAt: '2026-12-08T01:58:00.000Z', storeBusy: false, sources: [], agentPlugins: [] };

const answerWith = async (items: ReadonlyArray<Item>, text: unknown): Promise<Readonly<Record<string, unknown>>> => {
  const texts = {
    [`${RUN}/collect.json`]: JSON.stringify(COLLECT),
    [`${RUN}/plan-text.json`]: JSON.stringify(text),
    'work/.marcel/items.json': JSON.stringify({ nextId: 9999, items }),
  };
  const files = createFilesFake({ folders: { work: [] }, missing: ['work/teams-texts-2026-12-08.md'], texts });
  const places = { workspace: 'work', home: 'work/.marcel', store: 'store', version: '0.1.0', computerZone: 'Asia/Singapore' };
  const plan = createPlan({ files, reader: createStoreFake({}), clock: createClockFake('2026-12-08T02:00:00.000Z', 0), logger: createLoggerFake(), ...places });
  const done = await plan(`${RUN}/collect.json`, `${RUN}/plan-text.json`);
  return done.ok ? JSON.parse(renderPlan(done.value)) : { refused: done.error.message };
};

it('a long plan with no chosen rows is written, and its answer asks the agent to choose them', async () => {
  const long = [itemOf(1), ...manyItems(60).map((item): Item => ({ ...item, id: item.id + 100, kind: 'task', due: null }))];
  const byDate = await answerWith(long, {});

  expect(byDate['firstPage']).toBe('by date');
  expect(byDate['chooseRows']).toStartWith('The text file has no `firstPage`, so the rows of the first page stand by date, with no advice. Choose them');
  expect(await answerWith(long, { firstPage: { now: [{ id: 1 }] } })).not.toHaveProperty('chooseRows');
});

it('a short plan has no first page, and its answer asks for nothing', async () => {
  expect(await answerWith([itemOf(1)], {})).not.toHaveProperty('chooseRows');
});
