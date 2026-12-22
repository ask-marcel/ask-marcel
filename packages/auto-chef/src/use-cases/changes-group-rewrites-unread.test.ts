import { describe, expect, it } from 'bun:test';
import type { StoreSync } from '../domain/store-sync.ts';
import { err } from '../domain/result.ts';
import { createClockFake } from '../test-helpers/clock-fake.ts';
import { createFilesFake } from '../test-helpers/files-fake.ts';
import { createLoggerFake } from '../test-helpers/logger-fake.ts';
import { createStoreFake } from '../test-helpers/store-fake.ts';
import { createChanges } from './changes.ts';
import type { FilesError } from './ports/files.ts';
import type { Store } from './ports/store.ts';

const HOME = 'work/.auto-chef';
const STORE = `${HOME}/store`;
const RUNS = `${STORE}/_runs`;
const COLLECT = 'work/collect-output.json';
const MARKER = `${HOME}/store-sync.json`;
const SNAPSHOT = 'state/messages-2026-11-16T08-00-00Z.jsonl';
const AFTER = '2026-11-16T10:00:00.000Z';
const NOTE = 'Group inboxes/Planning/threads/2026-11-10-venue/venue.md';
const OLD_DAY = 'Chats/Budget/2026-11-10.md';

// A sync after the cursor that made the store reach back to 2 November. It held the group inboxes and the chats before.
const extension: StoreSync = {
  pid: 4242,
  startedAt: '2026-11-16T09:00:00.000Z',
  window: { since: '2026-11-02' },
  sources: ['--groups', 'all', '--chats', 'all'],
  background: true,
  earlier: { firstDay: '2026-11-14', sources: ['Group inboxes/Planning', 'Chats'] },
  end: { endedAt: '2026-11-16T12:00:00.000Z', ok: true, exitCode: 0, lastLine: 'done' },
};

// The counts of a run after the cursor, for a store whose folder of runs cannot be listed.
const countsWith = async (kind: FilesError['kind'], paths: ReadonlyArray<string>): Promise<unknown> => {
  const fake = createStoreFake({
    indexes: { [`${HOME}/${SNAPSHOT}`]: [], [`${STORE}/Mailbox/_meta/messages.jsonl`]: [] },
    files: paths.map((path) => ({ path, modifiedAt: AFTER })),
  });
  const store: Store = { ...fake, listFiles: async (folder) => (folder === RUNS ? err({ kind, path: folder, message: 'no list' }) : fake.listFiles(folder)) };
  const result = await createChanges({
    files: createFilesFake({
      texts: {
        [COLLECT]: JSON.stringify({ ok: true, startedAt: '2026-11-17T07:55:00.000Z', sources: [], agentPlugins: [] }),
        [`${HOME}/state.json`]: JSON.stringify({ cursor: '2026-11-16T08:00:00.000Z', snapshot: SNAPSHOT }),
        [MARKER]: JSON.stringify(extension),
        [`${STORE}/${NOTE}`]: '---\nlast_message: "2026-11-10T09:00:00Z"\n---\n',
      },
    }),
    store,
    clock: createClockFake('2026-11-17T08:00:00.000Z', 0),
    logger: createLoggerFake(),
    home: HOME,
    storeFolder: STORE,
    workspace: 'work',
    plugins: [],
    accounted: [],
    marker: MARKER,
  })(COLLECT);
  return result.ok ? { news: result.value.news, extensionBaseline: result.value.extensionBaseline } : result;
};

describe('a group thread note that was only written again', () => {
  it('stays news when the runs of the store are there but cannot be listed', async () => {
    expect(await countsWith('read-failed', [NOTE])).toEqual({ news: 1, extensionBaseline: 0 });
  });

  it('is a baseline when the store has no folder of runs', async () => {
    expect(await countsWith('not-found', [NOTE])).toEqual({ news: 0, extensionBaseline: 1 });
  });

  it('is added to what a longer store window gave: the baseline counts both', async () => {
    expect(await countsWith('not-found', [NOTE, OLD_DAY])).toEqual({ news: 0, extensionBaseline: 2 });
  });
});
