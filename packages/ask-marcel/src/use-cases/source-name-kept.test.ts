import { describe, expect, it } from 'bun:test';
import type { Change } from '../domain/changes.ts';
import { createFilesFake } from '../test-helpers/files-fake.ts';
import { withSourceNames } from './synced-sources.ts';

describe('the name of a source beside a changed note', () => {
  it('is added only to a note in a folder with another name, and each other change stays the same object', async () => {
    const fileAt = (path: string): Change => ({ source: 'file', group: 'news', kind: 'changed', path, at: '2026-12-01T08:00:00.000Z' });
    const plugin: Change = { source: 'plugin', group: 'news', kind: 'changed', plugin: 'news', path: 'Teams/Sales-4f1c09ab/a.md', at: '2026-12-01T08:00:00.000Z' };
    const record = JSON.stringify({ source: { kind: 'team', id: 't2', name: 'Sales' } });
    const files = createFilesFake({ texts: { 'store/Teams/Sales-4f1c09ab/.sync-state.json': record, 'store/Teams/Sales/.sync-state.json': record } });
    const same = [fileAt('Calendar/2026-12-01/a.md'), fileAt('Teams/Sales/General/a.md'), plugin];
    const other = fileAt('Teams/Sales-4f1c09ab/General/a.md');

    const [named, ...rest] = await withSourceNames(files, 'store', [other, ...same]);

    expect(named).toEqual({ ...other, sourceName: 'Sales' } as Change);
    expect(rest.map((change, index) => change === same[index])).toEqual([true, true, true]);
  });
});
