import { describe, expect, it } from 'bun:test';
import { createClockFake } from '../test-helpers/clock-fake.ts';
import { createFilesFake } from '../test-helpers/files-fake.ts';
import { createLoggerFake } from '../test-helpers/logger-fake.ts';
import { createStoreFake } from '../test-helpers/store-fake.ts';
import { createPlan } from './plan.ts';

const NOW = '2027-01-12T01:00:00.000Z';
const [WORKSPACE, HOME, STORE] = ['work', 'work/.marcel', 'work/.marcel/store'];
const [COLLECT, TEXT, PLAN] = [`${HOME}/collect.json`, `${HOME}/plan-text.json`, `${WORKSPACE}/ask-marcel-plan-2027-01-11.md`];

const pluginsLine = async (hasPlugins: boolean, receipt?: object): Promise<string> => {
  const texts = {
    [COLLECT]: JSON.stringify({ ok: true, startedAt: NOW, endedAt: NOW, agentPlugins: [], sources: [] }),
    [TEXT]: '{}',
    [`${HOME}/memory/profile.md`]: '- Time zone: Asia/Shanghai\n',
    ...(receipt !== undefined && { [`${HOME}/plugins-applied.json`]: JSON.stringify({ at: '2027-01-11T05:01:00.000Z', noReceipt: null, plugins: [], entries: [], ...receipt }) }),
  };
  const files = createFilesFake({ folders: { [WORKSPACE]: [] }, texts });
  const places = { workspace: WORKSPACE, home: HOME, store: STORE, version: '1.2.0', computerZone: 'Europe/Paris', hasPlugins: async () => hasPlugins };
  await createPlan({ files, reader: createStoreFake({ indexes: {} }), clock: createClockFake(NOW, 0), logger: createLoggerFake(), ...places })(COLLECT, TEXT);
  return (files.written[PLAN] ?? '').split('\n').find((line) => line.startsWith('- Plugins')) ?? '';
};

describe('the plugins line of an owner with no plugin', () => {
  it('says none, at the first plan and after a close', async () => {
    expect(await pluginsLine(false)).toBe('- Plugins: none');
    expect(await pluginsLine(false, {})).toBe('- Plugins: none');
  });

  it('keeps what the last close said: its reason, or a plugin that is gone now', async () => {
    const entries = [{ name: 'late-orders', hash: 'aaaaaaaaaaaa', result: 'applied', proof: 'one line', why: null }];

    expect(await pluginsLine(false, { noReceipt: 'closed by hand' })).toBe('- Plugins (last close 2027-01-11 13:01): closed with no receipt (closed by hand)');
    expect(await pluginsLine(false, { entries })).toBe('- Plugins (last close 2027-01-11 13:01): 1 applied');
  });

  it('is as before for an owner with a plugin', async () => {
    expect(await pluginsLine(true)).toBe('- Plugins: no receipt yet');
    expect(await pluginsLine(true, {})).toBe('- Plugins (last close 2027-01-11 13:01): no entry');
  });
});
