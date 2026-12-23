import { describe, expect, it } from 'bun:test';
import { err, ok } from '../domain/result.ts';
import type { StoreSync } from '../domain/store-sync.ts';
import { createClockFake } from '../test-helpers/clock-fake.ts';
import { createFilesFake } from '../test-helpers/files-fake.ts';
import type { FilesFake, FilesFakeSeed } from '../test-helpers/files-fake.ts';
import { createLoggerFake } from '../test-helpers/logger-fake.ts';
import type { LoggerFake } from '../test-helpers/logger-fake.ts';
import { createProcessesFake } from '../test-helpers/processes-fake.ts';
import type { ProcessesFake } from '../test-helpers/processes-fake.ts';
import type { StorePruneRequest } from './store-prune.ts';
import { createStorePrune } from './store-prune.ts';

const NOW = '2026-12-07T08:00:00.000Z';
const WORKSPACE = 'work';
const HOME = 'work/.marcel';
const STORE = 'work/.marcel/store';
const MARKER = `${HOME}/store-sync.json`;
const SETTING = `${HOME}/store-prune.json`;
const KEEP = `${HOME}/prune-keep.txt`;
const PRUNE_LIMIT = 1_800_000;
const STORE_ENTRIES = {
  [STORE]: [
    { name: '.sync-settings.json', isFolder: false, modifiedAt: NOW },
    { name: 'Mailbox', isFolder: true, modifiedAt: NOW },
  ],
};
const DRY_RUN = `ask-marcel-office-sync prune --older-than 30 --dry-run --prune-keep-folder Waiting --prune-keep-list ${KEEP} --out ${STORE} --keep-runs 30`;
const APPLY = `ask-marcel-office-sync prune --older-than 30 --prune-keep-folder Waiting --prune-keep-list ${KEEP} --out ${STORE} --keep-runs 30`;
// What ask-marcel-office-sync prints: a line for each unit of a dry run (with two spaces first), a line for each source, a log line, the total.
const SYNC_OUTPUT = [
  '  prune  Mailbox/threads/old-offer.md (last mail 2026-10-01)',
  '  keep   Mailbox/threads/open-task.md (an open flag)',
  'Mailbox: 12 pruned, 3 kept by a rule, 4.2 MB freed',
  '{"level":"warn","event":"prune.slow"}',
  '',
  'prune: 20 pruned, 5 kept by a rule, 6.1 MB freed',
  '',
].join('\n');
const SUMMARY = ['Mailbox: 12 pruned, 3 kept by a rule, 4.2 MB freed', 'prune: 20 pruned, 5 kept by a rule, 6.1 MB freed'];

const request = (mode: StorePruneRequest['mode']): StorePruneRequest => ({ mode, days: 30, keepFolders: ['Waiting'] });

type Ran = {
  readonly result: Awaited<ReturnType<ReturnType<typeof createStorePrune>>>;
  readonly files: FilesFake;
  readonly processes: ProcessesFake;
  readonly logger: LoggerFake;
};

const prune = async (
  asked: StorePruneRequest,
  seed: FilesFakeSeed = {},
  processes: ProcessesFake = createProcessesFake({ [DRY_RUN]: ok({ exitCode: 0, output: SYNC_OUTPUT }), [APPLY]: ok({ exitCode: 0, output: SYNC_OUTPUT }) })
): Promise<Ran> => {
  const files = createFilesFake({ entries: STORE_ENTRIES, ...seed });
  const logger = createLoggerFake();
  const storePrune = createStorePrune({ files, processes, clock: createClockFake(NOW, 0), logger, store: STORE, workspace: WORKSPACE, home: HOME, marker: MARKER });
  return { result: await storePrune(asked), files, processes, logger };
};

describe('setting the size limit of the store', () => {
  it('a dry run writes the keep list, runs ask-marcel-office-sync prune with --dry-run, gives the lines of each source and the total, and keeps no setting', async () => {
    const { result, files, processes, logger } = await prune(request('dry-run'));

    expect(result).toEqual({ ok: true, value: { mode: 'dry-run', days: 30, keepFolders: ['Waiting'], keptThreads: 0, summary: SUMMARY, setting: null } });
    expect(processes.started).toEqual([{ command: DRY_RUN.split(' '), cwd: WORKSPACE, timeoutMs: PRUNE_LIMIT }]);
    expect(Object.keys(files.written)).toEqual([KEEP]);
    expect(logger.calls).toEqual([{ level: 'info', event: 'store.prune', meta: { mode: 'dry-run', days: 30, keptThreads: 0 } }]);

    // With a setting already kept, the dry run shows it, and does not change it.
    // A setting with no keepFolders keeps no folder.
    const kept = await prune(request('dry-run'), { texts: { [SETTING]: JSON.stringify({ days: 60 }) } });
    expect(kept.result.ok && kept.result.value.setting).toEqual({ days: 60, keepFolders: [] });
    expect(kept.files.written[SETTING]).toBeUndefined();
  });

  it('--apply prunes, then keeps the setting: also when some files stay for the next run (exit code 3)', async () => {
    const applied = await prune(request('apply'));
    const filesStay = await prune(
      request('apply'),
      {},
      createProcessesFake({ [APPLY]: ok({ exitCode: 3, output: 'prune: 2 pruned, 0 kept by a rule, 1 MB freed, 1 file stays' }) })
    );

    const setting = { days: 30, keepFolders: ['Waiting'] };
    expect(applied.result).toEqual({ ok: true, value: { mode: 'apply', days: 30, keepFolders: ['Waiting'], keptThreads: 0, summary: SUMMARY, setting } });
    expect(applied.processes.started.map((run) => run.command.join(' '))).toEqual([APPLY]);
    expect(JSON.parse(applied.files.written[SETTING] ?? '')).toEqual(setting);
    expect(filesStay.result.ok && filesStay.result.value.summary).toEqual(['prune: 2 pruned, 0 kept by a rule, 1 MB freed, 1 file stays']);
    expect(JSON.parse(filesStay.files.written[SETTING] ?? '')).toEqual(setting);
  });

  it('a prune that fails, or that does not start, keeps no setting and gives the reason', async () => {
    const failed = await prune(
      request('apply'),
      {},
      createProcessesFake({ [APPLY]: ok({ exitCode: 4, output: 'ask-marcel-office-sync: the store is locked\nlocked by process 1234 since 08:00\n' }) })
    );
    const notStarted = await prune(request('apply'), {}, createProcessesFake({ [APPLY]: err({ kind: 'not-started', message: 'no ask-marcel-office-sync on the PATH' }) }));

    expect(failed.result).toEqual({ ok: false, error: { step: 'storePrune', cause: 'sync-failed', message: 'exit code 4: locked by process 1234 since 08:00' } });
    expect(notStarted.result).toEqual({ ok: false, error: { step: 'storePrune', cause: 'not-started', message: 'no ask-marcel-office-sync on the PATH' } });
    expect(failed.files.written[SETTING]).toBeUndefined();
    expect(notStarted.files.written[SETTING]).toBeUndefined();
  });

  it('--off removes the setting and prunes nothing; with no setting it has nothing to remove', async () => {
    const off = await prune(request('off'), { texts: { [SETTING]: JSON.stringify({ days: 30, keepFolders: [] }) } });
    const nothing = await prune(request('off'));
    const stuck = await prune(request('off'), { failRemoveAt: [SETTING] });

    const value = { mode: 'off' as const, days: null, keepFolders: [], keptThreads: null, summary: [], setting: null };
    expect(off.result).toEqual({ ok: true, value });
    expect(off.files.removed).toEqual([SETTING]);
    expect(off.processes.started).toEqual([]);
    expect(off.logger.calls).toEqual([{ level: 'info', event: 'store.prune', meta: { mode: 'off', days: null, keptThreads: null } }]);
    // A remove of a file that is not there is no error.
    expect(nothing.result).toEqual({ ok: true, value });
    expect(stuck.result).toEqual({ ok: false, error: { step: 'storePrune', cause: 'remove-failed', message: `cannot remove ${SETTING}` } });
  });

  it('no prune while a store sync runs, on a store that is not set up, or with no keep list', async () => {
    const running: StoreSync = {
      pid: 4242,
      startedAt: '2026-12-07T07:00:00.000Z',
      sources: ['--mailbox'],
      window: { since: '2026-12-04' },
      background: true,
      earlier: null,
      end: null,
    };
    const busy = await prune(request('apply'), { texts: { [MARKER]: JSON.stringify(running) } }, createProcessesFake({}, { running: [4242] }));
    const notSetUp = await prune(request('dry-run'), { entries: { [STORE]: [{ name: '.sync-settings.json', isFolder: false, modifiedAt: NOW }] } });
    const noList = await prune(request('dry-run'), { failWriteAt: [KEEP] });

    expect(busy.result).toEqual({
      ok: false,
      error: { step: 'storePrune', cause: 'store-busy', message: 'a store sync runs since 2026-12-07T07:00:00.000Z: try again when it ends' },
    });
    expect(notSetUp.result).toEqual({ ok: false, error: { step: 'storePrune', cause: 'not-set-up', message: 'the store is not set up: run store-setup first' } });
    expect(noList.result).toEqual({ ok: false, error: { step: 'writeKeepList', cause: 'write-failed', message: `cannot write ${KEEP}` } });
    for (const ran of [busy, notSetUp, noList]) expect(ran.processes.started).toEqual([]);

    const unkept = await prune(request('apply'), { failWriteAt: [SETTING] });
    const badSetting = await prune(request('dry-run'), { texts: { [SETTING]: '{"days": "thirty"}' } });
    expect(unkept.result).toEqual({ ok: false, error: { step: 'storePrune', cause: 'write-failed', message: `cannot write ${SETTING}` } });
    expect(badSetting.result).toEqual({
      ok: false,
      error: { step: 'readPruneSetting', cause: 'invalid-setting', message: `cannot read the prune setting in ${SETTING}: days must be a whole number from 1 to 36500` },
    });
  });
});
