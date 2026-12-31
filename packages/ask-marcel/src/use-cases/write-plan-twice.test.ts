import { expect, it } from 'bun:test';
import { ok } from '../domain/result.ts';
import { createClockFake } from '../test-helpers/clock-fake.ts';
import { createFilesFake } from '../test-helpers/files-fake.ts';
import { createLoggerFake } from '../test-helpers/logger-fake.ts';
import { createProcessesFake } from '../test-helpers/processes-fake.ts';
import { createWritePlan } from './write-plan.ts';

const HOME = 'C:/work/.marcel';
const [RUN, WRITES] = [`${HOME}/runs/2026-12-14T08-00-00Z`, `${HOME}/writes`];
const COLLECT = { ok: true, startedAt: '2026-12-14T08:00:00.000Z', endedAt: '2026-12-14T08:20:00.000Z', storeBusy: false };
const OFFER = { op: 'add', list: 'Tasks', title: 'Send the offer', due: '2026-12-18' };

const folder = (name: string): { readonly name: string; readonly isFolder: boolean; readonly modifiedAt: string } => ({ name, isFolder: true, modifiedAt: '' });

it('the same new task from two writers of one run is planned one time, and the second one stands under the refused lines', async () => {
  const files = createFilesFake({
    texts: {
      [`${RUN}/collect.json`]: JSON.stringify(COLLECT),
      [`${RUN}/moves.json`]: JSON.stringify({ version: 1, at: '', moves: [] }),
      ...Object.fromEntries(['mail', 'meeting'].map((name) => [`${RUN}/writes/${name}/ops.json`, JSON.stringify({ todo: [{ why: 'A promise.', op: OFFER }] })])),
    },
    entries: { [`${RUN}/writes`]: [folder('mail'), folder('meeting')], [WRITES]: [] },
  });
  const dryRun = ok({ exitCode: 0, output: JSON.stringify({ ok: true, data: { dryRun: true, changes: [{ action: 'x', target: '/x' }] } }) });
  const processes = createProcessesFake({ [`ask-marcel-office-write apply-todo-ops --file=${RUN}/writes/line-1.json --dry-run --output=json`]: dryRun });
  const writePlan = createWritePlan({ files, processes, clock: createClockFake('2026-12-14T09:00:00.000Z', 0), logger: createLoggerFake(), workspace: 'C:/work', home: HOME });

  const refused = [{ n: 2, title: 'Send the offer', reason: 'line 1 of this batch makes the same task already' }];
  expect(await writePlan(`${RUN}/collect.json`)).toMatchObject({ ok: true, value: { planned: 1, refused } });
  expect(processes.started).toHaveLength(1);
});
