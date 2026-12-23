import { describe, expect, it } from 'bun:test';
import { renderPaths } from './render-paths.ts';

describe('printing where the tools of the package are', () => {
  it('the paths print as one JSON document: the version of ask-marcel, each tool found, and the missing tools', () => {
    const paths = {
      version: '0.1.0',
      tools: [
        {
          tool: 'ask-marcel-office-read',
          path: 'C:/skill/bin/ask-marcel.exe',
          place: 'package',
          version: '1.0.0 (30e518b)',
          command: ['C:/skill/bin/ask-marcel.exe', 'tool', 'ask-marcel-office-read'],
        },
      ],
      missing: ['ask-marcel-office-sync'],
    };

    const printed = renderPaths(paths);

    expect(JSON.parse(printed)).toEqual(paths);
    expect(printed.startsWith('{\n  "version": "0.1.0",')).toBe(true);
  });
});
