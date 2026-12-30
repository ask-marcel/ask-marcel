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

  // Two of them run beside the first one: that way must not lose the starter.
  await collect([
    { name: pluginNameUnsafe('sales'), kind: 'script', rules: '', run: 'bun sales.ts' },
    { name: pluginNameUnsafe('boards'), kind: 'script', rules: '', run: 'bun boards.ts', sideBySide: 'web' },
    { name: pluginNameUnsafe('leads'), kind: 'script', rules: '', run: 'bun leads.ts', sideBySide: 'crm' },
  ]);

  expect(processes.started.map(({ command }) => command[0])).toEqual(['ask-marcel-office-sync']);
  expect(new Set(pluginProcesses.started.map(({ command }) => command[1]))).toEqual(new Set(['boards.ts', 'leads.ts', 'sales.ts']));
});
