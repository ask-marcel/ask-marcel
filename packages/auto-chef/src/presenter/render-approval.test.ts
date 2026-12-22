import { describe, expect, it } from 'bun:test';
import { renderApproval } from './render-plugins.ts';

describe('printing the yes of the owner for a plugin', () => {
  it('prints one JSON document: the approved plugins with the files that the yes covers, and the plugins that still wait', () => {
    const approval = {
      approved: [{ name: 'tickets', kind: 'script', command: 'bun sync.ts', files: ['.auto-chef/plugins/tickets.md', 'sync.ts'] }],
      waiting: [{ name: 'delegate', kind: 'rule', why: 'new', command: null, files: ['.auto-chef/plugins/delegate.md'] }],
    };

    expect(JSON.parse(renderApproval(approval))).toEqual(approval);
  });
});
