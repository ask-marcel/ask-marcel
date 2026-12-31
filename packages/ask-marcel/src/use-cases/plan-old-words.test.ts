import { expect, it } from 'bun:test';
import { createClockFake } from '../test-helpers/clock-fake.ts';
import type { FilesFake } from '../test-helpers/files-fake.ts';
import { createFilesFake } from '../test-helpers/files-fake.ts';
import { createLoggerFake } from '../test-helpers/logger-fake.ts';
import { createStoreFake } from '../test-helpers/store-fake.ts';
import { createPlan } from './plan.ts';

const [WORK, HOME, STAMP, FRIDAY] = ['work', 'work/.marcel', '2026-12-07T07-00-00Z', '2026-12-04T07-00-00Z'];
const RUN = `${HOME}/runs/${STAMP}`;
const PLAN = `${WORK}/ask-marcel-plan-2026-12-07.md`;
const COLLECT = { ok: true, startedAt: '2026-12-07T07:00:00.000Z', endedAt: '2026-12-07T07:03:00.000Z', storeBusy: false, sources: [], agentPlugins: [] };
const OLD = JSON.stringify({ summary: 'The offer is due today.' });

const filesOf = (text: string): FilesFake =>
  createFilesFake({
    folders: { [WORK]: [] },
    missing: [`${WORK}/teams-texts-2026-12-07.md`],
    entries: { [`${HOME}/runs`]: [FRIDAY, STAMP].map((name) => ({ name, isFolder: true, modifiedAt: '' })) },
    texts: {
      [`${RUN}/collect.json`]: JSON.stringify(COLLECT),
      [`${RUN}/changes-summary.json`]: JSON.stringify({ dueItems: [1] }),
      [`${RUN}/plan-text.json`]: text,
      [`${HOME}/runs/${FRIDAY}/plan-text.json`]: OLD,
      [`${HOME}/items.json`]: JSON.stringify({ nextId: 1, items: [] }),
    },
  });
const planWith = async (files: FilesFake): Promise<unknown> => {
  const deps = { files, reader: createStoreFake({}), clock: createClockFake('2026-12-07T07:05:00.000Z', 0), logger: createLoggerFake() };
  const plan = createPlan({ ...deps, workspace: WORK, home: HOME, store: 'store', version: '0.1.0', computerZone: 'UTC' });
  return plan(`${RUN}/collect.json`, `${RUN}/plan-text.json`);
};

it('a plan with the words of an earlier day is refused one time, with no plan written; then it is written, and the answer names them', async () => {
  const files = filesOf(OLD);
  const refused = await planWith(files);

  const message = expect.stringContaining(`cannot use the plan text in ${RUN}/plan-text.json: these words are of the plan of 2026-12-04: summary: "The offer is due today"`);
  expect(refused).toEqual({ ok: false, error: { step: 'plan', cause: 'invalid-text', message } });
  expect(files.written).not.toHaveProperty([PLAN]);
  expect(await planWith(files)).toMatchObject({ ok: true, value: { oldWords: ['summary: "The offer is due today"'] } });
  expect(files.written[PLAN]).toContain('The offer is due today.');
});

it('a plan with new words has no word on them in its answer', async () => {
  const result = await planWith(filesOf(JSON.stringify({ summary: 'The offer is late since Friday.' })));

  expect(result).toMatchObject({ ok: true });
  expect(result).not.toHaveProperty('value.oldWords');
});
