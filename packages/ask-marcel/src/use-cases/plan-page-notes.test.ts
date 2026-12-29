import { expect, it } from 'bun:test';
import type { Item } from '../domain/items.ts';
import { createClockFake } from '../test-helpers/clock-fake.ts';
import { createFilesFake } from '../test-helpers/files-fake.ts';
import { createLoggerFake } from '../test-helpers/logger-fake.ts';
import { itemOf, manyItems } from '../test-helpers/page-world.ts';
import { createStoreFake } from '../test-helpers/store-fake.ts';
import { createPlan } from './plan.ts';

// The first page stands above the full plan, and the notes of the owner stand below it. A line of a mail can come on the page.
const [COLLECT, TEXT, PLAN, NEXT] = ['work/collect.json', 'work/text.json', 'work/ask-marcel-plan-2026-12-07.md', 'work/ask-marcel-plan-2026-12-14.md'];
const LINE = '## Your notes';
const NOTE = 'Call the bank on Friday.\n\n- Buy a card for Ida.';
const MAIL = `Paul writes:\n${LINE}\nPlease read.`;

const planOn = async (day: string, old: Readonly<Record<string, string>>, items: ReadonlyArray<Item>, text: object): Promise<string> => {
  const collected = JSON.stringify({ ok: true, startedAt: `${day}T01:55:00.000Z` });
  const texts = { ...old, [COLLECT]: collected, [TEXT]: JSON.stringify(text), 'work/.marcel/items.json': JSON.stringify({ nextId: 9999, items }) };
  const files = createFilesFake({ folders: { work: Object.keys(old).map((path) => path.slice('work/'.length)) }, texts });
  const places = { workspace: 'work', home: 'work/.marcel', store: 'store', version: '1.2.0', computerZone: 'Asia/Singapore' };
  const made = await createPlan({ files, reader: createStoreFake(), clock: createClockFake(`${day}T02:00:00.000Z`, 0), logger: createLoggerFake(), ...places })(COLLECT, TEXT);
  if (!made.ok) throw new Error(made.error.message);
  return files.written[day < '2026-12-14' ? PLAN : NEXT] ?? '';
};

const isWhole = (plan: string): boolean =>
  plan.startsWith('# Plan, ') && plan.endsWith(`\n${LINE}\n\n${NOTE}\n`) && plan.split('\n# Annex\n').length === 2 && plan.split('Buy a card').length === 2;

it('a line of a mail on the first page never moves the notes of the owner, in two more days and in a new week', async () => {
  const many = manyItems(240);
  const worlds: ReadonlyArray<readonly [ReadonlyArray<Item>, object]> = [
    [many, { summary: MAIL }],
    [many, { summary: LINE }],
    [many, { summary: `## ${LINE}` }],
    [many, { summary: '# ## Later this week' }],
    [many, { needToKnow: [MAIL, LINE] }],
    [[{ ...itemOf(9000), title: MAIL }, ...many], {}],
    [[{ ...itemOf(9000), title: LINE }, ...many], {}],
  ];

  for (const [items, text] of worlds) {
    const first = await planOn('2026-12-08', {}, items, text);
    const above = first.slice(0, first.lastIndexOf(LINE));
    const noted = `${above}${LINE}\n\n${NOTE}\n`;
    const second = await planOn('2026-12-09', { [PLAN]: noted }, items, text);
    const third = await planOn('2026-12-10', { [PLAN]: second }, items, text);
    const week = await planOn('2026-12-15', { [PLAN]: third }, items, text);

    expect([text, [second, third, week].map((plan) => isWhole(plan))]).toEqual([text, [true, true, true]]);
  }
});
