import { describe, expect, it } from 'bun:test';
import { createFilesFake } from '../test-helpers/files-fake.ts';
import { noAccessOf, sourcesOf, zoneOf } from './plan-inputs.ts';

const PATHS = { profile: 'p.md', storeConfig: 's.json' };

describe('the inputs of the plan that never stop a run', () => {
  it('the zone: a store zone that is not a text is not used', async () => {
    const files = createFilesFake({ texts: { 's.json': '{"timezone": 8}' } });

    expect(await zoneOf(files, PATHS, 'Europe/Paris')).toEqual({ zone: 'Europe/Paris', source: 'computer', note: null });
  });

  it('the list of no access: its counts and its gap, and null with no list or an empty one', async () => {
    const files = createFilesFake({ texts: { 'a.json': '{"files":[{},{}],"whole":[{}],"unread":[{}],"gap":true}', 'b.json': '{"files":[{}],"gap":"yes"}', 'empty.json': '' } });

    expect(await noAccessOf(files, 'a.json')).toEqual({ files: 2, whole: 1, unread: 1, gap: true });
    expect(await noAccessOf(files, 'b.json')).toEqual({ files: 1, whole: 0, unread: 0, gap: false });
    expect(await noAccessOf(files, 'empty.json')).toBeNull();
    expect(await noAccessOf(files, 'missing.json')).toBeNull();
  });

  it('the sources of the collect summary: each with a text source and status, and a reason only when it is a text', () => {
    const sources = [
      { source: 'decant', status: 'done', seconds: 1 },
      { source: 'tickets', status: 'failed', seconds: 1, reason: 'exit code 1' },
      { source: 3, status: 'done' },
      { source: 'x', status: 3 },
      { source: 'y', status: 'failed', reason: 3 },
      'a source',
      null,
    ];

    expect(sourcesOf(JSON.stringify({ sources }))).toEqual([
      { source: 'decant', status: 'done' },
      { source: 'tickets', status: 'failed', reason: 'exit code 1' },
    ]);
    expect(sourcesOf('{"sources": {}}')).toEqual([]);
  });
});

describe('the sources of the collect, in more cases', () => {
  it('give no reason field to a source with no reason', () => {
    expect(sourcesOf(JSON.stringify({ sources: [{ source: 'decant', status: 'done', seconds: 1 }] }))).toStrictEqual([{ source: 'decant', status: 'done' }]);
  });
});
