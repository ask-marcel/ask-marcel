import { describe, expect, it } from 'bun:test';
import { createFilesFake } from '../test-helpers/files-fake.ts';
import { isStoreSetUp } from './store-set-up.ts';

const STORE = 'work/.marcel/store';
const setUpWith = async (list: unknown): Promise<boolean> =>
  isStoreSetUp(createFilesFake({ texts: { [`${STORE}/.chosen-sources.json`]: JSON.stringify(list) }, entries: { [STORE]: [] } }), STORE);

const calendar = { kind: 'calendar', id: 'calendar', name: 'Calendar' };
const refused = { ...calendar, refused: ['2026-11-28', '2026-11-29', '2026-11-30'] };

describe('a store with no source in it', () => {
  it('is set up when the sync tool still waits for a source, or when Microsoft refused each one for good', async () => {
    expect(await setUpWith({ version: 1, sources: [calendar], asked: [] })).toBe(true);
    expect(await setUpWith({ version: 1, sources: [refused], asked: [] })).toBe(true);
    expect(await setUpWith({ version: 1, sources: [calendar, refused], asked: [] })).toBe(true);
  });

  it('is not set up when the list is empty or damaged', async () => {
    expect(await setUpWith({ version: 1, sources: [], asked: [] })).toBe(false);
    expect(await setUpWith('nothing')).toBe(false);
  });
});
