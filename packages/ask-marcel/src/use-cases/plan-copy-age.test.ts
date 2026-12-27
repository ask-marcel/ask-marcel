import { expect, it } from 'bun:test';
import { createClockFake } from '../test-helpers/clock-fake.ts';
import { createFilesFake } from '../test-helpers/files-fake.ts';
import { createLoggerFake } from '../test-helpers/logger-fake.ts';
import { createStoreFake } from '../test-helpers/store-fake.ts';
import { createPlan } from './plan.ts';

const [AT, REST] = ['2026-12-07T09:05:00.000Z', '2026-12-07T08:30:00.000Z'];

const headAfter = async (collected: object): Promise<ReadonlyArray<string>> => {
  const summary = { ok: true, startedAt: AT, endedAt: AT, sources: [], agentPlugins: [], ...collected };
  const files = createFilesFake({ folders: { work: [] }, texts: { 'collect.json': JSON.stringify(summary), 'text.json': '{}' } });
  const places = { workspace: 'work', home: 'work/.marcel', store: 'work/.marcel/store', version: '0.1.0', computerZone: 'Europe/Paris' };
  const made = await createPlan({ files, reader: createStoreFake({ indexes: {} }), clock: createClockFake(AT, 0), logger: createLoggerFake(), ...places })(
    'collect.json',
    'text.json'
  );
  if (!made.ok) throw new Error(made.error.message);
  return (files.written[made.value.file] ?? '').split('\n').slice(2, 5);
};

it('the plan says from when its data is, under the time of the plan, and only after a small fetch', async () => {
  const line = '- Data as of: 10:05 for mail, calendar, chats and tasks. All the rest: 09:30';

  const small = await headAfter({ restAsOf: REST });
  expect(small[1]).toBe(line);
  const complete = await headAfter({});
  expect(complete.join('\n')).not.toContain('Data as of');
});
