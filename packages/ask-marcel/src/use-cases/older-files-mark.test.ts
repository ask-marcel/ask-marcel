import { describe, expect, it } from 'bun:test';
import type { Change } from '../domain/changes.ts';
import { ok } from '../domain/result.ts';
import { createFilesFake } from '../test-helpers/files-fake.ts';
import { createStoreFake } from '../test-helpers/store-fake.ts';
import { withOlderFilesLast } from './older-files.ts';
import type { Store } from './ports/store.ts';

const [ROOT, SEATS, AT] = ['store', 'OneDrive/Seats.csv.md', '2026-10-01T09:00:00.000Z'];
const [LAST_START, CURSOR] = [Date.parse('2026-12-01T08:00:01Z'), Date.parse('2026-12-01T08:01:01Z')];

const fileAt = (path: string): Change => ({ source: 'file', group: 'news', kind: 'changed', path, at: '2026-12-20T07:00:00.000Z' });
const mail: Change = { source: 'mail', group: 'news', kind: 'new', key: 'm1', at: AT, from: 'Sam', subject: 'Seats', folder: 'Inbox', note: 'a.md', changes: [] };

// A store with these run folders. `asked`: each folder that the code listed.
type Runs = { readonly store: Store; readonly asked: ReadonlyArray<string> };
const storeWith = (runs: ReadonlyArray<string>): Runs => {
  const asked: string[] = [];
  const listFiles: Store['listFiles'] = async (folder) => {
    asked.push(folder);
    return ok(folder === `${ROOT}/_runs` ? runs.map((run) => ({ path: `${run}/problems.jsonl`, modifiedAt: AT })) : []);
  };
  return { store: { ...createStoreFake(), listFiles }, asked };
};
const markedAt = async (runs: Runs, changes: ReadonlyArray<Change>, now: string, lastStart = LAST_START): Promise<ReadonlyArray<Change>> => {
  const files = createFilesFake({ texts: { [`${ROOT}/${SEATS}`]: ['---', `last_modified: "${AT}"`, '---', ''].join('\n') } });
  return withOlderFilesLast({ files, store: runs.store, storeFolder: ROOT }, changes, { cursor: CURSOR, lastStart, now: new Date(now) });
};
const MARKED = { ...fileAt(SEATS), copiedAgain: true } as Change;

describe('the mark of an old file that the update copied again', () => {
  it.each<[string, ReadonlyArray<string>, Change]>([
    ['is there while a run folder from before the last plan is there', ['2026-11-25T07-00-00.000Z', '2026-12-20T07-00-00.000Z'], MARKED],
    ['is not there when the oldest run folder is newer: one with a row can be gone', ['2026-12-20T07-00-00.000Z'], fileAt(SEATS)],
  ])('weeks after the last plan %s', async (_, runs, expected) => {
    expect(await markedAt(storeWith(runs), [fileAt(SEATS)], '2026-12-20T08:00:00Z')).toEqual([expected]);
  });

  it('is not there for a file that changed at the moment in which the last collect started', async () => {
    const [before, same] = [Date.parse(AT) + 1, Date.parse(AT)];
    const marked = await Promise.all([before, same].map(async (start) => markedAt(storeWith([]), [fileAt(SEATS)], '2026-12-02T08:00:00Z', start)));

    expect(marked).toEqual([[MARKED], [fileAt(SEATS)]]);
  });

  it('costs no look at the run folders when no file changed', async () => {
    const runs = storeWith([]);
    const changes = [mail, fileAt('Chats/Sam/2026-12-02.md')];

    expect([await markedAt(runs, changes, '2026-12-02T08:00:00Z'), runs.asked]).toEqual([changes, []]);
  });
});
