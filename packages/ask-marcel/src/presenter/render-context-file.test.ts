import { describe, expect, it } from 'bun:test';
import { renderContextFile } from './render-context-file.ts';

describe('printing the context file of a mail thread', () => {
  it('the context file prints as one JSON document with its path and whether it exists', () => {
    const contextFile = { path: 'C:/work/.auto-chef/context/51337066445541415141413d.md', exists: true };

    const printed = renderContextFile(contextFile);

    expect(JSON.parse(printed)).toEqual(contextFile);
    expect(printed.startsWith('{\n  "path": ')).toBe(true);
  });
});
