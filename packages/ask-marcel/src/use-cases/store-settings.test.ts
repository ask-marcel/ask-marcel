import { describe, expect, it } from 'bun:test';
import { createFilesFake } from '../test-helpers/files-fake.ts';
import { storeSettingsPath, windowOfStore } from './store-settings.ts';

const [NEW, OLD] = ['store/.sync-settings.json', 'store/.decant.json'];

describe('the settings file of the store', () => {
  it.each([
    ['the new name', { [NEW]: '{}' }, NEW],
    ['the new name when both are there', { [NEW]: '{}', [OLD]: '{}' }, NEW],
    ['the old name in a store that no sync of the new version opened yet', { [OLD]: '{}' }, OLD],
    ['the new name when no file is there', {}, NEW],
  ])('is read at %s', async (_, texts, path) => {
    const files = createFilesFake({ texts });

    expect(await storeSettingsPath(files, 'store')).toBe(path);
  });
});

describe('the window that the store keeps', () => {
  it.each([
    ['a count of days', { [NEW]: '{"sinceDays":30,"since":"2026-11-01"}' }, { sinceDays: 30 }],
    ['a first day', { [NEW]: '{"since":"2026-11-01"}' }, { since: '2026-11-01' }],
    ['a first day under the old name', { [OLD]: '{"since":"2026-11-01"}' }, { since: '2026-11-01' }],
    ['no window when the file gives none', { [NEW]: '{"timezone":"UTC"}' }, undefined],
    ['no window when the values are of another kind', { [NEW]: '{"sinceDays":"30","since":20261101}' }, undefined],
    ['no window when no file is there', {}, undefined],
  ])('is %s', async (_, texts, window) => {
    expect(await windowOfStore(createFilesFake({ texts }), 'store')).toEqual(window);
  });
});
