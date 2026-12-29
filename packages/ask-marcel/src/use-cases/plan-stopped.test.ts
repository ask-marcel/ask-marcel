import { expect, it } from 'bun:test';
import { createClockFake } from '../test-helpers/clock-fake.ts';
import { createFilesFake } from '../test-helpers/files-fake.ts';
import { createLoggerFake } from '../test-helpers/logger-fake.ts';
import { createStoreFake } from '../test-helpers/store-fake.ts';
import { createPlan } from './plan.ts';

const AT = '2026-12-07T09:05:00.000Z';
const HOME = 'work/.marcel';
const ON = { isOn: true, since: '2026-12-01T08:00:00.000Z', days: ['mon'], from: '07:00', to: '17:00', pausedUntil: null };
const FAILED = { at: '2026-12-07T09:00:00.000Z', result: 'failed', cause: 'sign-in', reason: 'Microsoft wants you to sign in again. Say "Ask Marcel, sign in".' };

const headWith = async (texts: Readonly<Record<string, string>>, signIn?: object): Promise<ReadonlyArray<string>> => {
  const summary = { ok: true, startedAt: AT, endedAt: AT, sources: [], agentPlugins: [], signIn };
  const files = createFilesFake({ folders: { work: [] }, texts: { 'collect.json': JSON.stringify(summary), 'text.json': '{}', ...texts } });
  const deps = { files, reader: createStoreFake({ indexes: {} }), clock: createClockFake(AT, 0), logger: createLoggerFake(), version: '0.1.0', computerZone: 'Europe/Paris' };
  const made = await createPlan({ ...deps, workspace: 'work', home: HOME, store: `${HOME}/store` })('collect.json', 'text.json');
  return made.ok ? (files.written[made.value.file] ?? '').split('\n') : [];
};

it('the plan says under its title that the background update stopped working, and nothing when it works or nobody switched it on', async () => {
  const log = { [`${HOME}/background-log.json`]: JSON.stringify({ lastGood: '2026-12-04T13:30:00.000Z', runs: [FAILED] }) };
  const on = { [`${HOME}/background.json`]: JSON.stringify(ON) };

  const head = await headWith({ ...on, ...log });
  expect(head.slice(1, 4)).toEqual(['', '**The background update has not worked since Friday 14:30: Microsoft wants you to sign in again. Say "Ask Marcel, sign in".**', '']);
  expect(head[4]).toStartWith('- Made: ');
  for (const other of [await headWith(log), await headWith(on), await headWith({ ...on, ...log }, { status: 'ok', endsAt: null })]) {
    expect(other[2]).toStartWith('- Made: ');
    expect(other.join('\n')).not.toContain('background');
  }
});
