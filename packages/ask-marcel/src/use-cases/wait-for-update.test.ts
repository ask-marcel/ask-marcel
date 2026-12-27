import { describe, expect, it } from 'bun:test';
import { ok } from '../domain/result.ts';
import { createDiskFake } from '../test-helpers/disk-fake.ts';
import { createLoggerFake } from '../test-helpers/logger-fake.ts';
import { createProcessesFake } from '../test-helpers/processes-fake.ts';
import type { CollectSummary } from './collect.ts';
import { createWaitingCollect } from './wait-for-update.ts';

const HOME = 'C:/work/.marcel';
const [STORE, MARKER] = [`${HOME}/store`, `${HOME}/store-sync.json`];
const [OWN_LOCK, STORE_LOCK] = [`${HOME}/background.lock`, `${STORE}/.sync.lock`];
const NOW = '2026-12-07T09:00:00.000Z';
const SUMMARY: CollectSummary = { ok: true, startedAt: NOW, endedAt: NOW, storeBusy: false, sources: [], agentPlugins: [] };

type Ran = { readonly waits: number; readonly seconds: number; readonly texts: ReadonlyArray<string>; readonly logged: ReadonlyArray<unknown> };

// A collect while these files are there. `ends`: after so many waits, the other update takes its locks away.
const collectWith = async (texts: Readonly<Record<string, string>>, ends = Number.POSITIVE_INFINITY, setBack = 0): Promise<Ran> => {
  const time = { now: Date.parse(NOW) };
  const state = { waits: 0, atCollect: 0, texts: [] as ReadonlyArray<string> };
  const disk = createDiskFake({ texts });
  const folders = {
    wait: async (ms: number) => {
      time.now += ms;
      state.waits += 1;
      // Fifteen minutes are 450 waits. A wait with no end fails here, and not by a time limit.
      if (state.waits > 1000) throw new Error('it waits with no end');
      if (state.waits === 5) time.now -= setBack;
      if (state.waits >= ends) for (const lock of [OWN_LOCK, STORE_LOCK]) disk.texts.delete(lock);
    },
  };
  const logger = createLoggerFake();
  const deps = { files: disk.files, folders, processes: createProcessesFake({}, { running: [8] }), clock: { now: () => new Date(time.now) }, logger, pid: 7 };
  const collect = createWaitingCollect({ ...deps, home: HOME, store: STORE, marker: MARKER }, async () => {
    state.atCollect = time.now;
    state.texts = disk.texts.keys().toArray();
    return ok(SUMMARY);
  });
  expect(await collect([])).toEqual(ok(SUMMARY));
  return { waits: state.waits, seconds: (state.atCollect - Date.parse(NOW)) / 1000, texts: state.texts, logged: logger.calls };
};

const lock = (pid: number): string => JSON.stringify({ pid, at: NOW, started: NOW });
const setUp = (end: object | null): string =>
  JSON.stringify({ pid: 999, startedAt: '2026-12-07T08:00:00.000Z', window: { since: '2026-09-01' }, sources: ['--mailbox'], background: true, earlier: null, end });

describe('a plan that starts while an update of the copy runs', () => {
  it.each([
    ['the background update', { [OWN_LOCK]: lock(8) }],
    ['an update that somebody started by hand', { [STORE_LOCK]: lock(8) }],
    ['one that came after a set-up that ended', { [STORE_LOCK]: lock(8), [MARKER]: setUp({ endedAt: NOW, ok: true, exitCode: 0, lastLine: '' }) }],
  ])('waits for the end of %s, and does not stop it', async (_, texts) => {
    const { waits, texts: atCollect, logged } = await collectWith(texts, 3);

    expect(waits).toBe(3);
    expect(atCollect).not.toContain(OWN_LOCK);
    expect(atCollect).not.toContain(STORE_LOCK);
    expect(logged).toEqual([{ level: 'info', event: 'collect.waited', meta: { ms: 6000 } }]);
  });

  it('waits fifteen minutes at most, and then uses the copy as it is', async () => {
    const { seconds, texts } = await collectWith({ [STORE_LOCK]: lock(8) });

    expect(seconds).toBe(900);
    expect(texts).toContain(STORE_LOCK);
  });

  it('waits no longer when the clock is set back, and stops when the computer slept', async () => {
    const [back, slept] = [await collectWith({ [STORE_LOCK]: lock(8) }, undefined, 10_800_000), await collectWith({ [STORE_LOCK]: lock(8) }, undefined, -10_800_000)];

    expect([back.waits, slept.waits]).toEqual([450, 5]);
  });

  it.each([
    ['nothing runs', {}],
    ['the start with the lock is gone', { [OWN_LOCK]: lock(999), [STORE_LOCK]: lock(999) }],
    ['the first copy still runs: that can take hours', { [STORE_LOCK]: lock(8), [MARKER]: setUp(null) }],
  ])('does not wait when %s', async (_, texts) => {
    const { waits, logged } = await collectWith(texts);

    expect([waits, logged]).toEqual([0, []]);
  });
});
