import { describe, expect, it } from 'bun:test';
import type { WaitingPlugin } from '../domain/plugin-approval.ts';
import { createClockFake } from '../test-helpers/clock-fake.ts';
import { createFilesFake } from '../test-helpers/files-fake.ts';
import { createLoggerFake } from '../test-helpers/logger-fake.ts';
import { createProcessesFake } from '../test-helpers/processes-fake.ts';
import { createToolsFake } from '../test-helpers/tools-fake.ts';
import { createCheckWorkspace } from './check-workspace.ts';

const HOME = '.marcel';
const [MEMORY, STORE, PLUGINS] = [`${HOME}/memory`, `${HOME}/store`, `${HOME}/plugins`];
const WAITING: WaitingPlugin = { name: 'tickets', kind: 'script', why: 'changed', command: 'bun sync.ts', files: ['sync.ts'] };

const readinessWith = async (waiting?: ReadonlyArray<WaitingPlugin>): Promise<unknown> => {
  const entries = { [STORE]: [{ name: 'Mailbox', isFolder: true, modifiedAt: '2026-12-22T00:00:00.000Z' }] };
  const check = createCheckWorkspace({
    files: createFilesFake({ texts: { [`${MEMORY}/folder-rules.md`]: '# Folder rules\n- Invoices go to the finance folder.' }, entries }),
    tools: createToolsFake(['ask-marcel-office-sync', 'ask-marcel-office-auth', 'ask-marcel-office-read', 'ask-marcel-office-write']),
    logger: createLoggerFake(),
    clock: createClockFake('2026-12-22T08:00:00.000Z', 0),
    processes: createProcessesFake(),
    memoryFolder: MEMORY,
    storeFolder: STORE,
    pluginsFolder: PLUGINS,
    marker: `${HOME}/store-sync.json`,
    home: HOME,
    oldHome: '.auto-chef',
  });
  const readiness = await check({ plugins: [], invalid: [], research: [], rules: [], noProof: [], ...(waiting && { waiting }) });
  return readiness.ok ? readiness.value : readiness.error;
};

describe('check and the plugins that wait for the yes of the owner', () => {
  it('names each one with its reason, and the workspace stays ready: the run goes on without it', async () => {
    expect(await readinessWith([WAITING])).toMatchObject({ ready: true, waitingPlugins: [WAITING] });
  });

  it('has no such field when no plugin waits', async () => {
    expect(await readinessWith([])).not.toHaveProperty('waitingPlugins');
    expect(await readinessWith()).not.toHaveProperty('waitingPlugins');
  });
});
