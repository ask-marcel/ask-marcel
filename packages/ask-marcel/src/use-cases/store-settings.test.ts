import { describe, expect, it } from 'bun:test';
import { createFilesFake } from '../test-helpers/files-fake.ts';
import { storeSettingsPath } from './store-settings.ts';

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
