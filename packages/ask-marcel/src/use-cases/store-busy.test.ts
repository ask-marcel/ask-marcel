import { describe, expect, it } from 'bun:test';
import { ok } from '../domain/result.ts';
import type { StoreSync } from '../domain/store-sync.ts';
import { createClockFake } from '../test-helpers/clock-fake.ts';
import { createFilesFake } from '../test-helpers/files-fake.ts';
import type { FilesFake } from '../test-helpers/files-fake.ts';
import { createLoggerFake } from '../test-helpers/logger-fake.ts';
import { createProcessesFake } from '../test-helpers/processes-fake.ts';
import type { ProcessesFake } from '../test-helpers/processes-fake.ts';
import { createStoreFake } from '../test-helpers/store-fake.ts';
import { createToolsFake } from '../test-helpers/tools-fake.ts';
import type { Readiness } from './check-workspace.ts';
import { createCheckWorkspace } from './check-workspace.ts';
import { createCollect } from './collect.ts';
import type { CollectSummary } from './collect.ts';
import { busyNow } from './store-busy.ts';
import { createStorePrune } from './store-prune.ts';
import type { StoreSetup } from './store-setup.ts';
import { createStoreSetup } from './store-setup.ts';

const HOME = 'work/.marcel';
const STORE = `${HOME}/store`;
const MARKER = `${HOME}/store-sync.json`;
const NOW = '2026-11-30T08:00:00.000Z';
const HELD = '2026-11-30T07:00:05.000Z';
const [SKILL, SYNC, OWN] = [4242, 777, 100];
const LOCK = `${JSON.stringify({ pid: SYNC, started: HELD, command: 'sync' })}\n`;
const LOCKED = `${STORE} is in use by ask-marcel-office-sync process 777 (sync, started ${HELD}). Wait for it to end. If that process is gone, delete ${STORE}/.sync.lock.`;
const PLAIN = 'another copy of Microsoft 365 runs now. Ask Marcel tries again by itself.';
const SOURCES = ['--mailbox', '--calendar'];
const FIRST = `ask-marcel-office-sync --out ${STORE} --keep-runs 30 --since-days 3 --yes ${SOURCES.join(' ')}`;
const UPDATE = `ask-marcel-office-sync update --out ${STORE} --keep-runs 30`;

// The first sync, whose program of the skill was stopped before it could write the end.
const orphan: StoreSync = { pid: SKILL, startedAt: '2026-11-30T07:00:00.000Z', window: { sinceDays: 3 }, sources: SOURCES, background: false, earlier: null, end: null };
const ended: StoreSync = { ...orphan, end: { endedAt: '2026-11-30T07:30:00.000Z', ok: true, exitCode: 0, lastLine: 'done' } };
const json = (sync: StoreSync): string => `${JSON.stringify(sync, undefined, 2)}\n`;

const filesWith = (sync: StoreSync | undefined, lock: string | undefined): FilesFake =>
  createFilesFake({
    texts: {
      [`${HOME}/memory/folder-rules.md`]: '# Folder rules',
      ...(sync !== undefined && { [MARKER]: json(sync) }),
      ...(lock !== undefined && { [`${STORE}/.sync.lock`]: lock }),
    },
    entries: { [STORE]: [{ name: 'Mailbox', isFolder: true, modifiedAt: HELD }] },
  });

const deps = (files: FilesFake, processes: ProcessesFake) =>
  ({ files, processes, logger: createLoggerFake(), clock: createClockFake(NOW, 0), store: STORE, workspace: 'work', marker: MARKER, home: HOME }) as const;

const checked = async (files: FilesFake, running: ReadonlyArray<number>): Promise<Readiness['storeSync'] | undefined> => {
  const processes = createProcessesFake({}, { running });
  const folders = { memoryFolder: `${HOME}/memory`, storeFolder: STORE, pluginsFolder: `${HOME}/plugins`, oldHome: 'work/.auto-chef' };
  const check = createCheckWorkspace({ ...deps(files, processes), ...folders, tools: createToolsFake([]) });
  const readiness = await check({ plugins: [], invalid: [], research: [], rules: [], noProof: [] });
  return readiness.ok ? readiness.value.storeSync : undefined;
};

const collected = async (files: FilesFake, processes: ProcessesFake): Promise<CollectSummary | undefined> => {
  const summary = await createCollect(deps(files, processes))([]);
  return summary.ok ? summary.value : undefined;
};

const setupOf = (files: FilesFake, processes: ProcessesFake): StoreSetup =>
  createStoreSetup({ ...deps(files, processes), reader: createStoreFake({}), pid: OWN, self: ['ask-marcel'] });

describe('a store that a sync writes in now', () => {
  it('a sync that goes on after its program was stopped still runs: check says so, with its own start', async () => {
    const files = filesWith(orphan, LOCK);

    expect(await checked(files, [SYNC])).toEqual({
      status: 'running',
      running: true,
      background: false,
      startedAt: HELD,
      sources: SOURCES,
      endedAt: null,
      exitCode: null,
      lastLine: '',
    });
    const gone = await checked(files, []);
    expect(gone?.status).toBe('failed');
  });

  it('an update that somebody started by hand runs too: check names no source, because no record names them', async () => {
    const byHand = { status: 'running' as const, running: true, background: false, startedAt: HELD, sources: [], endedAt: null, exitCode: null, lastLine: '' };

    expect(await checked(filesWith(undefined, LOCK), [SYNC])).toEqual(byHand);
    expect(await checked(filesWith({ ...ended, background: true }, LOCK), [SYNC])).toEqual(byHand);
    const after = await checked(filesWith(ended, undefined), [SYNC]);
    expect(after?.status).toBe('done');
  });

  it('a lock whose process is gone, or that a crash cut, holds nothing', async () => {
    const at = new Date(NOW);
    const busyWith = async (lock: string, running: ReadonlyArray<number>): Promise<unknown> => busyNow(deps(filesWith(undefined, lock), createProcessesFake({}, { running })), at);

    expect(await busyWith(LOCK, [SYNC])).toEqual({ pid: SYNC, since: HELD });
    expect(await busyWith(LOCK, [])).toBeUndefined();
    expect(await busyWith('{"pid": 7', [7, SYNC])).toBeUndefined();
    expect(await busyWith('{"pid": "777"}', [SYNC])).toBeUndefined();
    // A lock with no time: the time of now stands for its start.
    expect(await busyWith('{"pid": 777}', [SYNC])).toEqual({ pid: SYNC, since: NOW });
  });

  it('collect starts no second sync, and the plan uses the store as it is', async () => {
    const processes = createProcessesFake({}, { running: [SYNC] });

    const summary = await collected(filesWith(orphan, LOCK), processes);

    expect([summary?.ok, summary?.storeBusy, summary?.sources]).toEqual([
      false,
      true,
      [{ source: 'ask-marcel-office-sync', status: 'busy', seconds: 0, reason: `a store sync runs since ${HELD}: the plan uses the store as it is` }],
    ]);
    expect(processes.started).toEqual([]);
  });

  it('a sync that starts at the same moment as the collect is no failure, and nobody is told to delete a file', async () => {
    const processes = createProcessesFake({ [UPDATE]: ok({ exitCode: 4, output: `${LOCKED}\n` }) });

    const summary = await collected(filesWith(ended, undefined), processes);

    expect([summary?.ok, summary?.storeBusy, summary?.sources]).toEqual([false, true, [{ source: 'ask-marcel-office-sync', status: 'busy', seconds: 0, reason: PLAIN }]]);
  });

  it('a plugin that ends with 4 is a failure: the code means a held store for the sync tool only', async () => {
    const plugin = { name: 'desk', kind: 'script', run: 'desk-export', body: '', file: 'desk.md' } as never;
    const processes = createProcessesFake({ 'desk-export': ok({ exitCode: 4, output: 'no desk' }) });

    const summary = await createCollect(deps(filesWith(ended, undefined), processes))([plugin]);

    expect(summary.ok && summary.value.sources[1]).toEqual({ source: 'desk', status: 'failed', seconds: 0, reason: 'exit code 4: no desk' });
    expect(summary.ok && summary.value.storeBusy).toBe(false);
  });

  it('store-setup and a prune are refused while the sync goes on, and the record of that sync stays', async () => {
    const files = filesWith(orphan, LOCK);
    const processes = createProcessesFake({}, { running: [SYNC] });
    const refused = {
      ok: false,
      error: {
        step: 'store-setup',
        cause: 'sync-running',
        message: `a store sync runs since ${HELD} (process 777): wait for its end (check gives storeSync), then run store-setup again`,
      },
    };

    expect(await setupOf(files, processes).wait({ sinceDays: 3 }, SOURCES)).toEqual(refused as never);
    expect(await setupOf(files, processes).background({ sinceDays: 3 }, SOURCES)).toEqual(refused as never);
    const prune = await createStorePrune(deps(files, processes))({ mode: 'dry-run', days: 30, keepFolders: [] });

    expect(!prune.ok && [prune.error.cause, prune.error.message]).toEqual(['store-busy', `a store sync runs since ${HELD}: try again when it ends`]);
    expect([files.written, processes.started, processes.detached]).toEqual([{}, [], []]);
  });

  it('a sync that the store refuses at the last moment puts the record before it back, and says why in plain words', async () => {
    const processes = createProcessesFake({ [FIRST]: ok({ exitCode: 4, output: LOCKED }) });
    const files = filesWith(ended, undefined);

    const summary = await setupOf(files, processes).wait({ sinceDays: 3 }, SOURCES);

    expect(summary.ok && [summary.value.ok, summary.value.lastLine]).toEqual([false, PLAIN]);
    expect(files.written[MARKER]).toBe(json(ended));

    const first = filesWith(undefined, undefined);
    await setupOf(first, processes).wait({ sinceDays: 3 }, SOURCES);
    expect(JSON.parse(first.written[MARKER] ?? '').end).toEqual({ endedAt: NOW, ok: false, exitCode: 4, lastLine: PLAIN });
  });
});
