import { describe, expect, it } from 'bun:test';
import { itemOf, meetingOf, TODAY } from '../test-helpers/page-world.ts';
import { LATER, pageOf, rowIds, sectionIn, textWith } from '../test-helpers/week-world.ts';
import type { Item } from './items.ts';
import { readerWords } from './reader-words.ts';

const TOMORROW = '2026-12-09';
const near = (count: number, more: Partial<Item> = {}): ReadonlyArray<Item> => Array.from({ length: count }, (_, at) => itemOf(at + 1, { deadline: TOMORROW, ...more }));
const idsIn = (page: string, part: string): ReadonlyArray<string> => rowIds(sectionIn(page, part));
const numbers = (from: number, to: number): ReadonlyArray<string> => Array.from({ length: to - from + 1 }, (_, at) => `#${from + at}`);

describe('more than 7 near deadlines on one day', () => {
  it('all have a row in Now while the page has words, the most urgent first', () => {
    const items = [...near(20), itemOf(30, { deadline: TODAY }), ...LATER];
    const page = pageOf({ items });

    expect(idsIn(page, 'Now')).toEqual(['#30', ...numbers(1, 20)]);
    expect(page).not.toContain('no row here');
  });

  it('stop at 700 words, take no row of another part, and the line names the others', () => {
    const decisions = Array.from({ length: 8 }, (_, at) => itemOf(at + 200, { kind: 'decision', due: TODAY }));
    const meetings = Array.from({ length: 30 }, (_, at) => meetingOf(`E${at}`, '2026-12-08T03:00:00Z', '2026-12-08T03:30:00Z', `Meeting ${at} on the plan`));
    const page = pageOf({ items: [...near(60, { title: 'Send the numbers of the offer' }), ...decisions, ...LATER], meetings });
    const rows = idsIn(page, 'Now').length;

    expect(readerWords(page)).toBeGreaterThan(680);
    expect(readerWords(page)).toBeLessThanOrEqual(700);
    expect(rows).toBeGreaterThan(7);
    expect(idsIn(page, 'Decide')).toHaveLength(8);
    expect(page).toContain(`no row here: ${60 - rows}** (#${rows + 1}, `);
  });

  it('are added under the rows of the agent, with the title of the item', () => {
    const items = [...near(9), ...LATER];
    const page = pageOf({ items, text: textWith({ now: items.slice(2, 9).map(({ id }) => ({ id, text: 'Call the bank' })) }) });

    expect(idsIn(page, 'Now')).toEqual([...numbers(3, 9), '#1', '#2']);
    expect(page).toContain('\n\nAlso due by tomorrow:\n\n- #1 Item 1 (deadline 2026-12-09)\n- #2 Item 2 (deadline 2026-12-09)\n\n');
  });

  it('name the day on a Friday, and give no such list when 7 rows have them all', () => {
    const friday = { now: new Date('2026-12-11T02:00:00.000Z') };
    const items = [...near(8, { deadline: '2026-12-14' }), ...LATER];

    expect(pageOf({ items, ...friday })).toContain('\n\nAlso due by 2026-12-14:\n\n- #8 Item 8 (deadline 2026-12-14)\n');
    expect(pageOf({ items: items.slice(1), ...friday })).not.toContain('Also due by');
  });

  it('are the only rows over 7: what is only due today has none', () => {
    const items = [...near(9, { due: TODAY, deadline: null }), ...LATER];

    expect(idsIn(pageOf({ items }), 'Now')).toHaveLength(7);
  });

  it('change no limit of Decide and Team', () => {
    const page = pageOf({ items: [...near(12, { kind: 'decision' }), ...LATER] });

    expect(idsIn(page, 'Decide')).toHaveLength(10);
    expect(page).toContain('no row here: 2** (#11, #12)');
  });
});
