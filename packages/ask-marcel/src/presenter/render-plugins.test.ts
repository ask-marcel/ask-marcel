import { describe, expect, it } from 'bun:test';
import { renderPlugins } from './render-plugins.ts';

describe('printing the plugins of a workspace', () => {
  it('the plugin summary prints as one JSON document with plugins, invalid, research and rules', () => {
    const summary = {
      plugins: [
        { name: 'tickets', kind: 'script' as const, rules: '## Read', hash: 'aaaaaaaaaaaa', proof: null, always: false },
        { name: 'plan-copy', kind: 'rule' as const, rules: '## Rules', hash: 'bbbbbbbbbbbb', proof: 'the copy on the task', always: true },
      ],
      invalid: [{ file: 'plain.md', reason: 'no-front-matter' }],
      research: [],
      rules: [],
      noProof: [],
    };

    const printed = renderPlugins(summary);

    expect(JSON.parse(printed)).toEqual(summary);
    expect(printed.startsWith('{\n  "plugins": [')).toBe(true);
  });
});
