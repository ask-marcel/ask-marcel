import { expect, it } from 'bun:test';
import { ok } from '../domain/result.ts';
import { createClockFake } from '../test-helpers/clock-fake.ts';
import type { FilesFakeSeed } from '../test-helpers/files-fake.ts';
import { createFilesFake } from '../test-helpers/files-fake.ts';
import { createLoggerFake } from '../test-helpers/logger-fake.ts';
import { createProcessesFake } from '../test-helpers/processes-fake.ts';
import { createWritePlan } from './write-plan.ts';

const HOME = 'C:/work/.marcel';
const [RUN, WRITES, FRIDAY] = [`${HOME}/runs/2026-12-14T08-00-00Z`, `${HOME}/writes`, '2026-12-11T09-00-00Z'];
const EARLIER = `${WRITES}/${FRIDAY}.json`;
const COLLECT = { ok: true, startedAt: '2026-12-14T08:00:00.000Z', endedAt: '2026-12-14T08:20:00.000Z', storeBusy: false };
const [OFFER, BUDGET] = ['Send the offer', 'Read the budget'].map((title) => ({ op: 'add', list: 'Tasks', title, due: '2026-12-18' }));
const LINE = { n: 1, kind: 'task', command: 'apply-todo-ops', options: {}, op: OFFER, thread: null, from: null, last: null, messages: [], title: 'Send the offer', why: 'x' };

const fridayWith = (state: string): string => {
  const lines = [{ ...LINE, state, before: [null], reason: null }];
  return JSON.stringify({ version: 1, id: FRIDAY, run: `${HOME}/runs/2026-12-11T08-00-00Z`, collectStartedAt: COLLECT.startedAt, collectedAt: COLLECT.endedAt, lines });
};
type Ran = { readonly result: unknown; readonly started: number; readonly table: string };
const planAfter = async (state: string, seed: FilesFakeSeed = {}): Promise<Ran> => {
  const files = createFilesFake({
    texts: {
      [`${RUN}/collect.json`]: JSON.stringify(COLLECT),
      [`${RUN}/moves.json`]: JSON.stringify({ version: 1, at: '', moves: [] }),
      [`${RUN}/writes/offers/ops.json`]: JSON.stringify({ todo: [OFFER, BUDGET].map((op) => ({ why: 'A promise.', op })) }),
      [EARLIER]: fridayWith(state),
    },
    entries: { [`${RUN}/writes`]: [{ name: 'offers', isFolder: true, modifiedAt: '' }], [WRITES]: [{ name: `${FRIDAY}.json`, isFolder: false, modifiedAt: '' }] },
    ...seed,
  });
  const dryRun = ok({ exitCode: 0, output: JSON.stringify({ ok: true, data: { dryRun: true, changes: [{ action: 'x', target: '/x' }] } }) });
  const commandOf = (n: number): string => `ask-marcel-office-write apply-todo-ops --file=${RUN}/writes/line-${String(n)}.json --dry-run --output=json`;
  const processes = createProcessesFake({ [commandOf(1)]: dryRun, [commandOf(2)]: dryRun });
  const writePlan = createWritePlan({ files, processes, clock: createClockFake('2026-12-14T09:00:00.000Z', 0), logger: createLoggerFake(), workspace: 'C:/work', home: HOME });
  return { result: await writePlan(`${RUN}/collect.json`), started: processes.started.length, table: files.written[`${RUN}/write-batch.md`] ?? '' };
};

it('a task that a batch of an earlier run made stands under the refused lines before the yes, with the way to have it again; the others are planned', async () => {
  const { result, started, table } = await planAfter('done');

  const reason = expect.stringContaining(`the batch ${FRIDAY} made this task already. If the owner deleted it`);
  expect(result).toMatchObject({ ok: true, value: { planned: 1, refused: [{ n: 1, title: 'Send the offer', reason }] } });
  expect(started).toBe(1);
  expect(table).toContain('1 lines planned, 1 refused');
  expect(table.slice(table.indexOf('Refused lines'))).toContain('| 1 | Send the offer |');
});

it('a task that failed, has no sure answer, or was put back is planned again', async () => {
  for (const state of ['failed', 'unknown', 'undone']) {
    const { result } = await planAfter(state);
    expect(result).toMatchObject({ ok: true, value: { planned: 2, refused: [] } });
  }
});

it('earlier batches that cannot be read stop the plan before the first program start', async () => {
  const folder = await planAfter('done', { failEntriesAt: [WRITES] });
  const file = await planAfter('done', { failReadAt: [EARLIER] });

  expect(folder).toMatchObject({ result: { ok: false, error: { step: 'writePlan', cause: 'read-failed', message: `cannot list ${WRITES}` } }, started: 0 });
  expect(file).toMatchObject({ result: { ok: false, error: { cause: 'read-failed', message: `cannot read ${EARLIER}` } }, started: 0 });
});
