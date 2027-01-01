import { expect, it } from 'bun:test';
import { createClockFake } from '../test-helpers/clock-fake.ts';
import { createFilesFake } from '../test-helpers/files-fake.ts';
import { createLoggerFake } from '../test-helpers/logger-fake.ts';
import { createStoreFake } from '../test-helpers/store-fake.ts';
import { createPlan } from './plan.ts';

// The file with the open work is gone. A plan made now would show no open work, and would take the place of the last one that does.
const NOW = '2027-01-12T01:00:00.000Z';
const [WORKSPACE, HOME] = ['work', 'work/.marcel'];
const [COLLECT, TEXT, LAST] = [`${HOME}/collect.json`, `${HOME}/plan-text.json`, 'ask-marcel-plan-2027-01-04.md'];

it('makes no plan, and writes nothing, while the open work of the last plan is missing', async () => {
  const texts = {
    [COLLECT]: JSON.stringify({ ok: true, startedAt: NOW, endedAt: NOW, agentPlugins: [], sources: [] }),
    [TEXT]: '{}',
    [`${WORKSPACE}/${LAST}`]: '## Waiting on others\n\n| #9 | 2027-01-08 | Kim | Read it |\n',
  };
  const files = createFilesFake({ folders: { [WORKSPACE]: [LAST] }, texts });
  const places = { workspace: WORKSPACE, home: HOME, store: `${HOME}/store`, version: '1.2.0', computerZone: 'Europe/Paris' };
  const made = await createPlan({ files, reader: createStoreFake({ indexes: {} }), clock: createClockFake(NOW, 0), logger: createLoggerFake(), ...places })(COLLECT, TEXT);

  expect(made).toMatchObject({ ok: false, error: { step: 'items', cause: 'items-missing' } });
  expect(files.written).toEqual({});
});
