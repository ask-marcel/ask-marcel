import { expect, it } from 'bun:test';
import { parseBatch } from '../domain/batch-file.ts';
import { createClockFake } from '../test-helpers/clock-fake.ts';
import { createFilesFake } from '../test-helpers/files-fake.ts';
import { createProcessesFake } from '../test-helpers/processes-fake.ts';
import { prepared } from './apply-checks.ts';

const [HOME, ID, AT] = ['C:/work/.marcel', '2026-12-17T09-15-00Z', '2026-12-17T08:00:00.000Z'];
const TASK = { kind: 'task', command: 'apply-todo-ops', options: {}, op: { op: 'add', list: 'Tasks', title: 'Call the bank', due: '2026-12-18' }, messages: [] };
const REST = { thread: null, from: null, last: null, title: 'Call the bank', why: 'x', before: [null], reason: null };

it('a second start of a batch does not take its own done line for the line of a different batch', async () => {
  const lines = ['done', 'planned'].map((state, at) => ({ ...TASK, ...REST, n: at + 1, state }));
  const text = JSON.stringify({ version: 1, id: ID, run: `${HOME}/runs/2026-12-17T08-00-00Z`, collectStartedAt: AT, collectedAt: AT, lines });
  const folder = `${HOME}/writes`;
  const files = createFilesFake({ texts: { [`${folder}/${ID}.json`]: text }, entries: { [folder]: [{ name: `${ID}.json`, isFolder: false, modifiedAt: '' }] } });
  const batch = parseBatch(text);
  const deps = { files, processes: createProcessesFake(), clock: createClockFake('2026-12-17T09:30:00.000Z', 0), workspace: 'C:/work', home: HOME, pid: 1 };
  const ready = batch.ok ? await prepared(deps, batch.value, []) : undefined;

  expect(ready).toMatchObject({ ok: true, value: { lines: [{ state: 'done' }, { state: 'planned' }] } });
});
