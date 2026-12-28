import { describe, expect, it } from 'bun:test';
import { offPluginLines, offPluginsOf } from './off-plugins.ts';

describe('the plan lines of the plugins that are off', () => {
  it('names a changed plugin with the files that changed, and the words that switch it on', () => {
    expect(offPluginLines([{ name: 'boards', why: 'changed', files: ['.marcel/plugins/boards.md', 'sync.ts'] }])).toEqual([
      '- Plugin **boards** is off (changed since your yes: boards.md, sync.ts). This run worked without it. To switch it on, say "Ask Marcel, switch on the plugin boards": you see it first, and then you say yes or no.',
    ]);
  });

  it('says of a new plugin that it waits for the yes, with no list of files', () => {
    const [line = ''] = offPluginLines([{ name: 'tickets', why: 'new', files: ['.marcel/plugins/tickets.md'] }]);

    expect(line).toStartWith('- Plugin **tickets** is off (new, and it waits for your yes). This run');
  });

  it('takes from the list only what the plan needs, and nothing when no list is there', () => {
    expect(offPluginsOf([{ name: 'boards', kind: 'script', why: 'changed', command: 'bun sync.ts', files: ['sync.ts'], warning: 'w' }])).toEqual([
      { name: 'boards', why: 'changed', files: ['sync.ts'] },
    ]);
    expect(offPluginsOf(undefined)).toEqual([]);
    expect(offPluginLines([])).toEqual([]);
  });
});
