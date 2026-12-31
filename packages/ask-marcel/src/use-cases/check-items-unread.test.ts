import { expect, it } from 'bun:test';
import { createClockFake } from '../test-helpers/clock-fake.ts';
import { createFilesFake } from '../test-helpers/files-fake.ts';
import { createLoggerFake } from '../test-helpers/logger-fake.ts';
import { createProcessesFake } from '../test-helpers/processes-fake.ts';
import { createToolsFake } from '../test-helpers/tools-fake.ts';
import type { Readiness } from './check-workspace.ts';
import { createCheckWorkspace } from './check-workspace.ts';

const HOME = 'work/.marcel';
const [MEMORY, STORE, ITEMS] = [`${HOME}/memory`, `${HOME}/store`, `${HOME}/items.json`];
const TOOLS = ['ask-marcel-office-sync', 'ask-marcel-office-auth', 'ask-marcel-office-read', 'ask-marcel-office-write'];

// A workspace that is ready but for its item file.
const checked = async (items?: string): Promise<Readiness | undefined> => {
  const files = createFilesFake({
    texts: { [`${MEMORY}/folder-rules.md`]: '# Folder rules', ...(items !== undefined && { [ITEMS]: items }) },
    entries: { [STORE]: [{ name: 'Mailbox', isFolder: true, modifiedAt: '' }] },
  });
  const folders = { memoryFolder: MEMORY, storeFolder: STORE, pluginsFolder: `${HOME}/plugins`, home: HOME, oldHome: 'work/.auto-chef', marker: `${HOME}/store-sync.json` };
  const world = { files, tools: createToolsFake(TOOLS), logger: createLoggerFake(), processes: createProcessesFake(), clock: createClockFake('2026-12-07T07:00:00.000Z', 0) };
  const check = createCheckWorkspace({ ...world, ...folders });
  const read = await check({ plugins: [], invalid: [], research: [], rules: [], noProof: [] });
  return read.ok ? read.value : undefined;
};

it('a workspace with an item file that is cut is not ready, and the answer says why', async () => {
  const cut = `cannot read the items in ${ITEMS}: the file is damaged or cut`;

  expect(await checked('{"nextId": 26, "items": [')).toMatchObject({ ready: false, itemsUnread: cut });
});

it('with a good item file, or with none yet, it is ready and the answer has no word on it', async () => {
  for (const items of ['{"nextId": 1, "items": []}', undefined]) {
    const readiness = await checked(items);
    expect(readiness?.ready).toBe(true);
    expect(readiness).not.toHaveProperty('itemsUnread');
  }
});
