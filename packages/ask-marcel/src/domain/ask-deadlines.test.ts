import { describe, expect, it } from 'bun:test';
import { askDeadlines } from './ask-deadlines.ts';

// Tuesday: the near days end on Wednesday.
const TODAY = '2026-12-08';
const undated = (count: number): ReadonlyArray<{ readonly id: number }> => Array.from({ length: count }, (_, at) => ({ id: at + 1 }));

describe('the items whose deadline nobody looked for yet', () => {
  it('come 20 in one run, with the count of the others', () => {
    const { noDeadlineYet, noDeadlineLeft } = askDeadlines(undated(292), TODAY);

    expect(noDeadlineYet).toHaveLength(20);
    expect(noDeadlineLeft).toBe(272);
    expect(askDeadlines(undated(20), TODAY)).not.toHaveProperty('noDeadlineLeft');
  });

  it('come with today and tomorrow first, then the late ones with the newest first, then the later days, and last those with no day', () => {
    const items = [
      { id: 1, due: null },
      { id: 2, due: '2026-12-01' },
      { id: 3, due: '2026-12-20' },
      { id: 4, due: TODAY },
      { id: 5, due: '2026-12-07' },
      { id: 6 },
      { id: 7, due: TODAY },
      { id: 8, due: '2026-12-09' },
      { id: 9, due: '2026-12-10' },
    ];

    expect(askDeadlines(items, TODAY)).toEqual({ noDeadlineYet: [4, 7, 8, 5, 2, 9, 3, 1, 6] });
  });

  it('all get their turn over the next runs, also those with no day, and the count says how many are left', () => {
    const days = [null, null, '2026-12-01', TODAY, '2026-12-30'];
    let items: ReadonlyArray<Parameters<typeof askDeadlines>[0][number]> = Array.from({ length: 60 }, (_, at) => ({ id: at + 1, due: days[at % days.length] ?? null }));
    const runs: (readonly [number, number])[] = [];
    const named: number[] = [];
    for (let run = 0; run < 4; run += 1) {
      const { noDeadlineYet = [], noDeadlineLeft = 0 } = askDeadlines(items, TODAY);
      runs.push([noDeadlineYet.length, noDeadlineLeft]);
      named.push(...noDeadlineYet);
      items = items.map((item) => (noDeadlineYet.includes(item.id) ? { ...item, deadline: null } : item));
    }

    expect(runs).toEqual([
      [20, 40],
      [20, 20],
      [20, 0],
      [0, 0],
    ]);
    expect(new Set(named).size).toBe(60);
    expect(items.filter(({ id }) => named.slice(40).includes(id)).every(({ due }) => due === null)).toBe(true);
  });

  it('come again in the next run while they have no answer, beside items with one', () => {
    const items = [
      { id: 1, due: TODAY, deadline: null },
      { id: 2, due: null },
      { id: 3, due: '2026-12-10' },
      { id: 4, due: '2026-12-08', deadline: '2026-12-09' },
    ];

    expect(askDeadlines(items, TODAY)).toEqual({ noDeadlineYet: [3, 2] });
    // An entry that does not say its day at all is no item of the file.
    expect(askDeadlines([...items, { id: 5 }], TODAY)).toEqual({ noDeadlineYet: [3, 2] });
  });

  it('are not asked for when each has an answer, or when there is no item', () => {
    expect(askDeadlines([{ id: 1, due: TODAY, deadline: null }], TODAY)).toEqual({});
    expect(askDeadlines([], TODAY)).toEqual({});
  });
});
