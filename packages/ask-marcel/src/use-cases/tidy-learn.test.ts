import { describe, expect, it } from 'bun:test';
import { createFilesFake } from '../test-helpers/files-fake.ts';
import { tidyLearn } from './tidy-learn.ts';

const HOME = 'work/.auto-chef';
const FILE = `${HOME}/learn/candidates.md`;
const NOW = new Date('2026-12-22T08:00:00.000Z');
const HEAD = ['# Candidates', '', '| First seen | Last seen | Output | Pattern | Example | Count |', '|:---|:---|:---|:---|:---|:---|'];
const tableOf = (...rows: ReadonlyArray<string>): string => [...HEAD, ...rows, ''].join('\n');

describe('the candidates of the learn loop', () => {
  it('a candidate stays 30 days after it was last seen, whatever its first day: a pattern that comes back each 3 weeks can reach its third time', async () => {
    const comesBack = '| 2026-10-20 | 2026-12-01 | Mail draft | Shorter greeting | Hi -> Hello | 2 |';
    const onTheLimit = '| 2026-09-01 | 2026-11-22 | Mail draft | No list | - | 1 |';
    const over = '| 2026-11-21 | 2026-11-21 | Mail draft | No thanks | - | 1 |';
    const noDay = '| 2026-12-01 | | Mail draft | Bold | - | 1 |';
    const files = createFilesFake({ texts: { [FILE]: tableOf(comesBack, onTheLimit, over, noDay) } });

    const tidied = await tidyLearn(files, HOME, NOW);

    expect(tidied).toEqual({
      ok: true,
      value: { snapshots: [], expiredRows: [{ file: 'learn/candidates.md', rows: 1 }], unreadRows: [{ file: 'learn/candidates.md', row: noDay }] },
    });
    expect(files.written).toEqual({ [FILE]: tableOf(comesBack, onTheLimit, noDay) });
  });
});
