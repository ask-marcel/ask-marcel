import { describe, expect, it } from 'bun:test';
import { createFilesFake } from '../test-helpers/files-fake.ts';
import { createStoreFake } from '../test-helpers/store-fake.ts';
import { countsOf, rowsAfter } from './late-sources.ts';

const [ROOT, CURSOR, AFTER] = ['store', Date.parse('2026-12-01T08:00:00Z'), '2026-12-02T07:00:00.000Z'];
const RUNS = ['2026-12-02T07-00-00.000Z', '2026-12-02T08-00-00.000Z'].map((run) => `${run}/changes.jsonl`);
const rowOf = (path: string): string => JSON.stringify({ run: AFTER, path, key: path, kind: 'added', when: AFTER });

const pathsWith = async (texts: ReadonlyArray<string>): Promise<ReadonlyArray<string>> => {
  const files = createFilesFake({ texts: Object.fromEntries(RUNS.map((run, index) => [`${ROOT}/_runs/${run}`, texts[index] ?? ''])) });
  const store = createStoreFake({ outputs: { [`${ROOT}/_runs`]: RUNS.map((path) => ({ path, modifiedAt: AFTER })) } });
  const rows = await rowsAfter({ files, store, storeFolder: ROOT }, CURSOR);
  return rows.keys().toArray();
};

describe('the rows of the change files after the last plan', () => {
  it('prove nothing when one of two files has a cut last line', async () => {
    const [one, two] = [rowOf('a.md'), rowOf('b.md')];

    expect(await pathsWith([`${one}\n`, `${two}\n`])).toEqual(['a.md', 'b.md']);
    expect(await pathsWith([`${one}\n`, two])).toEqual([]);
  });
});

const record = (name: string): string => JSON.stringify({ source: { kind: 'team', id: 't1', name } });

describe('the name of a source in the line of the older items', () => {
  it('is "Mailbox" for the mailbox, also when its record has another name', async () => {
    const files = createFilesFake({ texts: { [`${ROOT}/Mailbox/.sync-state.json`]: record('Sam'), [`${ROOT}/Teams/Sales-4f1c09ab/.sync-state.json`]: record('Sales') } });
    const counts = await countsOf({ files, store: createStoreFake(), storeFolder: ROOT }, ['Mailbox', 'Teams/Sales-4f1c09ab', 'Mailbox']);

    expect(Object.fromEntries(counts)).toEqual({ Mailbox: 2, 'Teams/Sales': 1 });
  });
});
