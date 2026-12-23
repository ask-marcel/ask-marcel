import { describe, expect, it } from 'bun:test';
import type { Change } from '../domain/changes.ts';
import { createClockFake } from '../test-helpers/clock-fake.ts';
import { createFilesFake } from '../test-helpers/files-fake.ts';
import { createLoggerFake } from '../test-helpers/logger-fake.ts';
import { createStoreFake } from '../test-helpers/store-fake.ts';
import { createChanges } from './changes.ts';
import { rewrittenCards } from './planner-rewrites.ts';

// ask-marcel-office-sync 0.3.0 counted the completed day of a Planner card in UTC. The first update of the next version writes
// such a note again with the day of the zone, with no row in the change file. The notes and the rows here are the ones that the
// real code of both versions wrote for an invented plan, in the zone Asia/Shanghai.
const STORE = 'work/.marcel/store';
const RUNS = `${STORE}/_runs`;
const RUN = '2026-12-23T12-00-05.692Z/changes.jsonl';
const FIRST_RUN = '2026-12-22T10-00-10.515Z/changes.jsonl';
const CURSOR = '2026-12-22T11:00:00.000Z';
const AFTER = '2026-12-23T12:00:18.000Z';
const [K1, K4] = ['Planner/Launch/Doing/Card k1.md', 'Planner/Launch/Doing/Card k4.md'];

const noteOf = (id: string, completed: string, more: ReadonlyArray<string> = []): string =>
  [
    '---',
    `source: https://planner.cloud.microsoft/webui/plan/plan-1/view/board/task/${id}`,
    'plan: Launch',
    'bucket: Doing',
    'progress: done',
    ...more,
    'assigned_to:',
    '  - Alex Roe',
    'due: "2026-12-29"',
    `completed: "${completed}"`,
    'created: "2026-12-15T01:30:00Z"',
    `task_id: ${id}`,
    'plan_id: plan-1',
    'bucket_id: b1',
    'synced_at: "2026-12-23T12:00:17.179Z"',
    '---',
    '',
    `# Card ${id}`,
    '',
    'Words',
    '',
  ].join('\n');
const NOTES = { [`${STORE}/${K1}`]: noteOf('k1', '2026-12-19'), [`${STORE}/${K4}`]: noteOf('k4', '2026-12-18', ['priority: urgent']) };
const rowOf = (fields: Readonly<Record<string, unknown>>): string => {
  const row = { run: '2026-12-23T12:00:05.692Z', source_kind: 'plan', source: 'Launch', key: 'k4', kind: 'updated', what: ['content'], who: 'unknown', when: null };
  return `${JSON.stringify({ ...row, path: K4, previous_path: null, archive_path: null, ...fields })}\n`;
};

const changed = (path: string): Change => ({ source: 'file', group: 'news', kind: 'changed', path, at: AFTER });
type Case = {
  readonly rows?: string;
  readonly notes?: Readonly<Record<string, string>>;
  readonly runs?: ReadonlyArray<string>;
  readonly now?: string;
  readonly paths?: ReadonlyArray<string>;
};

const judge = async ({ rows = rowOf({}), notes = NOTES, runs = [FIRST_RUN, RUN], now = AFTER, paths = [K1, K4] }: Case): Promise<ReadonlyArray<string>> => {
  const files = createFilesFake({ texts: { ...notes, [`${RUNS}/${RUN}`]: rows, [`${RUNS}/${FIRST_RUN}`]: '' } });
  const modifiedAt = (path: string): string => (path === RUN ? AFTER : '2026-12-22T10:00:20.000Z');
  const store = createStoreFake({ outputs: { [RUNS]: runs.map((path) => ({ path, modifiedAt: modifiedAt(path) })) } });
  const rewritten = await rewrittenCards(
    { files, store, storeFolder: STORE },
    paths.map((path) => changed(path)),
    Date.parse(CURSOR),
    new Date(now)
  );
  return [...rewritten];
};

describe('a Planner card that the store update wrote again', () => {
  it('is not news, and a card that changed in the same update stays news', async () => {
    expect(await judge({})).toEqual([K1]);
  });

  it('is not news when the update had no row at all', async () => {
    expect(await judge({ runs: [FIRST_RUN] })).toEqual([K1, K4]);
  });

  it.each([
    ['is new', rowOf({ key: 'k1', kind: 'added', what: [], path: K1 })],
    ['is in a bucket or a plan with a new name', rowOf({ key: 'k1', kind: 'moved', what: [], path: K1 })],
  ])('is news when it %s', async (_, row) => {
    expect(await judge({ rows: row + rowOf({}) })).toEqual([]);
  });

  it('is news when a To Do row has its id: that is another item', async () => {
    expect(await judge({ rows: rowOf({ source_kind: 'todo', key: 'k1' }) })).toEqual([K1, K4]);
  });

  it.each([
    ['a line of the change file is cut', { rows: `${rowOf({})}{"run":"2026-12-23T12:00:05.692Z","source_ki` }],
    ['a row has no key', { rows: rowOf({ key: undefined }) }],
    ['the store has no change file', { runs: ['2026-12-23T12-00-05.692Z/problems.jsonl'] }],
    ['a run folder can be deleted since the last closed run', { runs: [RUN], now: '2026-12-29T11:00:00.001Z' }],
    ['the note has no id', { notes: { ...NOTES, [`${STORE}/${K1}`]: '# Card k1\n' } }],
    ['the note cannot be read', { notes: {} }],
  ])('is news when %s', async (_, more: Case) => {
    expect(await judge({ paths: [K1], ...more })).toEqual([]);
  });

  it('is not news beside a changed note of another source, and with a problem file in the run', async () => {
    const runs = [FIRST_RUN, RUN, '2026-12-23T12-00-05.692Z/problems.jsonl'];

    expect(await judge({ runs, paths: ['People/Alex Roe.md', K1] })).toEqual([K1]);
  });

  it('is looked for only when a card changed: with none, the program lists no run folder', async () => {
    const folders: string[] = [];
    const store = createStoreFake({});
    const listFiles: typeof store.listFiles = async (folder) => {
      folders.push(folder);
      return store.listFiles(folder);
    };

    await rewrittenCards({ files: createFilesFake({}), store: { ...store, listFiles }, storeFolder: STORE }, [changed('People/Alex Roe.md')], Date.parse(CURSOR), new Date(AFTER));

    expect(folders).toEqual([]);
  });

  it('is not judged when it is no card', async () => {
    const path = 'To Do/Garden/undated/Buy seeds.md';

    expect(await judge({ paths: [path], notes: { [`${STORE}/${path}`]: noteOf('k1', '2026-12-19') } })).toEqual([]);
  });

  it('is a baseline in the change gate, and only the changed card is in the digest', async () => {
    const [home, snapshot, collect] = ['work/.marcel', 'state/messages-2026-12-22T11-00-00Z.jsonl', 'work/collect.json'];
    const texts = {
      ...NOTES,
      [`${RUNS}/${RUN}`]: rowOf({}),
      [`${home}/state.json`]: JSON.stringify({ cursor: CURSOR, snapshot }),
      [collect]: JSON.stringify({ ok: true, startedAt: '2026-12-23T12:00:00.000Z', sources: [], agentPlugins: [] }),
    };
    const files = createFilesFake({ texts });
    const store = createStoreFake({
      indexes: { [`${home}/${snapshot}`]: [], [`${STORE}/Mailbox/_meta/messages.jsonl`]: [] },
      files: [K1, K4].map((path) => ({ path, modifiedAt: AFTER })),
      outputs: { [RUNS]: [{ path: RUN, modifiedAt: AFTER }] },
    });
    const places = { home, storeFolder: STORE, workspace: 'work', plugins: [], accounted: [], marker: `${home}/store-sync.json` };

    const result = await createChanges({ files, store, clock: createClockFake('2026-12-23T12:01:00.000Z', 0), logger: createLoggerFake(), ...places })(collect);

    if (!result.ok) throw new Error(result.error.message);
    expect(result.value).toMatchObject({ news: 1, extensionBaseline: 1 });
    expect(files.written[result.value.digestFile]).toContain(K4);
    expect(files.written[result.value.digestFile]).not.toContain(K1);
  });
});
