import { describe, expect, it } from 'bun:test';
import { renderChanges } from './render-changes.ts';

describe('printing the changes of a run', () => {
  it('the changes summary prints as one JSON document with the counts and the paths of the changes file and the digest', () => {
    const summary = {
      stamp: '2026-11-17T08-00-00Z',
      baseline: false,
      nothingNew: false,
      since: '2026-11-16T08:00:00.000Z',
      news: 2,
      owner: 1,
      badLines: 0,
      ownWrites: 1,
      extensionBaseline: 0,
      changesFile: 'work/.auto-chef/runs/2026-11-17T08-00-00Z/changes.jsonl',
      digestFile: 'work/.auto-chef/runs/2026-11-17T08-00-00Z/digest.md',
      noAccess: 1,
      noAccessWhole: 1,
      noAccessUnread: 0,
      noAccessGap: false,
      noAccessFile: 'work/.auto-chef/runs/2026-11-17T08-00-00Z/no-access.json',
      pruned: 2,
      inboxFile: 'work/.auto-chef/runs/2026-11-17T08-00-00Z/inbox.json',
      inboxThreads: 4,
      pluginsChanged: [{ name: 'plan-copy', change: 'changed' }],
      alwaysDue: ['plan-copy'],
    };

    const printed = renderChanges(summary);

    expect(JSON.parse(printed)).toEqual(summary);
    expect(printed.startsWith('{\n  "stamp": "2026-11-17T08-00-00Z",')).toBe(true);
  });
});
