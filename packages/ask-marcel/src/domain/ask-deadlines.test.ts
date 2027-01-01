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

  it('come with the nearest day first: today, then later, then the late ones with the newest first, then those with no day', () => {
    const items = [
      { id: 1, due: null },
      { id: 2, due: '2026-12-01' },
      { id: 3, due: '2026-12-20' },
      { id: 4, due: TODAY },
      { id: 5, due: '2026-12-07' },
      { id: 6 },
      { id: 7, due: TODAY },
    ];

    expect(askDeadlines(items, TODAY)).toEqual({ noDeadlineYet: [4, 7, 3, 5, 2, 1, 6] });
  });

  it('come again in a later run when their day is near, also after the first answers', () => {
    const items = [
      { id: 1, due: TODAY, deadline: null },
      { id: 2, due: '2026-12-09' },
      { id: 3, due: '2026-12-10' },
      { id: 4, due: '2026-12-01' },
      { id: 5, due: null },
      { id: 6, due: '2026-12-08', deadline: '2026-12-09' },
    ];

    expect(askDeadlines(items, TODAY)).toEqual({ noDeadlineYet: [2, 4] });
  });

  it('are not asked for when each has an answer, or when there is no item', () => {
    expect(askDeadlines([{ id: 1, due: TODAY, deadline: null }], TODAY)).toEqual({});
    expect(askDeadlines([], TODAY)).toEqual({});
  });
});
