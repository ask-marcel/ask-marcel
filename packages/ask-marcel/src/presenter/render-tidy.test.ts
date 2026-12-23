import { describe, expect, it } from 'bun:test';
import { renderTidy } from './render-tidy.ts';

describe('printing what tidy did', () => {
  it('the tidy summary prints as one JSON document with the deleted paths, the moved rows, the rows it cannot read and the expired archives', () => {
    const summary = {
      deleted: ['runs/2026-11-15T08-00-00Z'],
      moved: [{ file: 'decisions.md', to: 'memory/archive/2026-10/decisions.md', rows: 1 }],
      unreadRows: [{ file: 'key-dates.md', row: '| 2026-13-01 | Fair | mail | Owner |' }],
      expiredArchives: ['2025-10'],
      expiredRows: [{ file: 'learn/candidates.md', rows: 1 }],
    };

    const printed = renderTidy(summary);

    expect(JSON.parse(printed)).toEqual(summary);
    expect(printed.startsWith('{\n  "deleted": [')).toBe(true);
  });
});
