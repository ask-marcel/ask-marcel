import { expect, it } from 'bun:test';
import { pluginNameUnsafe } from '../domain/plugin.ts';
import { createClockFake } from '../test-helpers/clock-fake.ts';
import { createFilesFake } from '../test-helpers/files-fake.ts';
import { createLoggerFake } from '../test-helpers/logger-fake.ts';
import { createProcessesFake } from '../test-helpers/processes-fake.ts';
import { createCollect } from './collect.ts';

it('a collect starts its plugins with their own starter, so that a stop reaches them and not the sync tool', async () => {
  const [HOME, STORE] = ['work/.marcel', 'work/.marcel/store'];
  const files = createFilesFake({ entries: { [STORE]: [{ name: 'Mailbox', isFolder: true, modifiedAt: '2026-12-29T08:00:00.000Z' }] } });
  const [processes, pluginProcesses] = [createProcessesFake(), createProcessesFake()];
  const places = { store: STORE, workspace: 'work', marker: `${HOME}/store-sync.json`, home: HOME };
  const collect = createCollect({ files, processes, pluginProcesses, clock: createClockFake('2026-12-29T08:00:00.000Z', 0), logger: createLoggerFake(), ...places });

  await collect([{ name: pluginNameUnsafe('sales'), kind: 'script', rules: '', run: 'bun sales.ts' }]);

  expect(processes.started.map(({ command }) => command[0])).toEqual(['ask-marcel-office-sync']);
  expect(pluginProcesses.started.map(({ command }) => command)).toEqual([['bun', 'sales.ts']]);
});
