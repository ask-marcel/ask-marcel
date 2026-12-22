import { describe, expect, it } from 'bun:test';
import { createFilesFake } from '../test-helpers/files-fake.ts';
import { createLoggerFake } from '../test-helpers/logger-fake.ts';
import { createDone } from './done.ts';

const COLLECT = JSON.stringify({ ok: true, startedAt: '2026-12-22T08:00:00.000Z', endedAt: '2026-12-22T08:05:00.000Z', sources: [], agentPlugins: [] });
const RECEIPT = JSON.stringify({ plugins: [{ name: 'delegate', hash: 'aa', result: 'applied', proof: 'one line' }] });

describe('closing a run with an entry of a plugin that changed after the yes', () => {
  it('is refused with the true reason, and no file changes', async () => {
    const files = createFilesFake({ texts: { 'collect.json': COLLECT, 'receipt.json': RECEIPT } });
    const done = createDone({
      files,
      logger: createLoggerFake(),
      home: '.auto-chef',
      workspace: 'work',
      storeFolder: 'store',
      plugins: [],
      agentPlugins: [],
      waiting: ['delegate'],
    });

    expect(await done('collect.json', { pluginsFile: 'receipt.json', noReceipt: null })).toMatchObject({
      ok: false,
      error: { cause: 'invalid-receipt', message: 'the plugin file changed, and it waits for the yes of the owner: delegate (`plugins approve`)' },
    });
    expect(files.written).toEqual({});
  });
});
