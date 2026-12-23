import { describe, expect, it } from 'bun:test';
import { syncedSourceIn } from '../domain/synced-source.ts';
import { createFilesFake } from '../test-helpers/files-fake.ts';
import type { FolderEntry } from './ports/files.ts';
import { syncedSources } from './synced-sources.ts';

const folder = (name: string): FolderEntry => ({ name, isFolder: true, modifiedAt: '2026-12-01T08:00:00.000Z' });
const stateOf = (kind: unknown, name: unknown, more: Readonly<Record<string, unknown>> = {}): string => JSON.stringify({ version: 1, source: { kind, id: 'x', name }, ...more });

describe('the state file of a source', () => {
  it.each([
    [
      'a site',
      stateOf('site', 'Garden', { drives: { d1: { name: 'Documents' }, d2: { name: 'Pictures' } } }),
      { kind: 'site', name: 'Garden', parts: ['library Documents', 'library Pictures'] },
    ],
    ['a team', stateOf('team', 'Garden', { channels: { c1: { name: 'General' } } }), { kind: 'team', name: 'Garden', parts: ['channel General'] }],
    ['the chats', stateOf('chats', 'Chats', { chats: { a: { name: 'Budget' } } }), { kind: 'chats', name: 'Chats', parts: ['chat Budget'] }],
    ['a group', stateOf('group', 'Garden'), { kind: 'group', name: 'Garden (group inbox)', parts: [] }],
    ['the lists of a site', stateOf('lists', 'Garden', { lists: { l1: { name: 'Tools' } } }), { kind: 'lists', name: 'Garden (lists)', parts: [] }],
  ])('gives the name that a failed row has, and the parts: %s', (_, text, source) => {
    expect(syncedSourceIn(text)).toEqual(source);
  });

  it.each([['{"cut'], ['{}'], [stateOf(1, 'Garden')], [stateOf('site', null)]])('gives no source when it is damaged: %s', (text) => {
    expect(syncedSourceIn(text)).toBeUndefined();
  });
});

describe('the sources of a store', () => {
  it('are in its folders and in the folders of a category, not in its own folders', async () => {
    const files = createFilesFake({
      entries: {
        store: ['Chats', 'Teams', '_archive', '.cache', 'Notes'].map((name) => folder(name)),
        'store/Teams': [folder('Garden v1.2'), folder('_old')],
        'store/_archive': [folder('Roof')],
      },
      texts: {
        'store/Chats/.sync-state.json': stateOf('chats', 'Chats'),
        'store/Teams/Garden v1.2/.sync-state.json': stateOf('team', 'Garden v1.2'),
        'store/Teams/_old/.sync-state.json': stateOf('team', 'Old'),
        'store/_archive/Roof/.sync-state.json': stateOf('team', 'Roof'),
        'store/.cache/.sync-state.json': stateOf('team', 'Cache'),
      },
    });

    const found = await syncedSources(files, 'store');

    expect(found.map(({ name }) => name)).toEqual(['Chats', 'Garden v1.2']);
  });

  it('are none when the store cannot be listed', async () => {
    expect(await syncedSources(createFilesFake({ failEntriesAt: ['store'] }), 'store')).toEqual([]);
  });
});
