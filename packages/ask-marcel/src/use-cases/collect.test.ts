import { describe, expect, it } from 'bun:test';
import type { Plugin } from '../domain/plugin.ts';
import { pluginNameUnsafe } from '../domain/plugin.ts';
import { err, ok } from '../domain/result.ts';
import { createClockFake } from '../test-helpers/clock-fake.ts';
import { createFilesFake } from '../test-helpers/files-fake.ts';
import type { FilesFake } from '../test-helpers/files-fake.ts';
import { createLoggerFake } from '../test-helpers/logger-fake.ts';
import { createProcessesFake } from '../test-helpers/processes-fake.ts';
import { createCollect } from './collect.ts';
import type { StoreSync } from '../domain/store-sync.ts';

const STORE = 'work/.marcel/store';
const WORKSPACE = 'work';
const START = '2026-11-17T08:00:00.000Z';
const OFFICE_SYNC = `ask-marcel-office-sync update --out ${STORE} --keep-runs 30`;
const MARKER = 'work/.marcel/store-sync.json';
const HOME = 'work/.marcel';
const SETTING = `${HOME}/store-prune.json`;
const KEEP = `${HOME}/prune-keep.txt`;
const THREADS = `${STORE}/Mailbox/_meta/threads.jsonl`;
const SYNC_LIMIT = 1_800_000;
const PLUGIN_LIMIT = 900_000;

const script = (name: string, run: string): Plugin => ({ name: pluginNameUnsafe(name), kind: 'script', rules: '', run });
const tickets = script('tickets', 'bun tools/tickets.ts --since 2d');
const dashboards = script('dashboards', 'bun tools/dashboards.ts');
const commits = script('commits', 'bun tools/commits.ts');
const transcripts: Plugin = { name: pluginNameUnsafe('transcripts'), kind: 'agent', rules: '## Read\n- Read all new transcripts.' };

const cloudLogs: Plugin = { name: pluginNameUnsafe('cloud-logs'), kind: 'tool', command: 'cloudcli', rules: '## Research\n- Tools: `cloudcli logs`.' };

// A store with one source: the store is set up.
// Its one source has a `_` inside its name, beside the own files of ask-marcel-office-sync.
const storeReady = (): FilesFake =>
  createFilesFake({
    entries: {
      [STORE]: [
        { name: '.sync-settings.json', isFolder: false, modifiedAt: START },
        { name: '_archive', isFolder: true, modifiedAt: START },
        { name: 'Sites_2026', isFolder: true, modifiedAt: START },
      ],
    },
  });

const done = (source: string): { source: string; status: 'done'; seconds: number } => ({ source, status: 'done', seconds: 30 });

describe('collecting the sources of a run', () => {
  it('a collect starts ask-marcel-office-sync update and each script plugin, and records each source as done with its duration', async () => {
    const processes = createProcessesFake();
    const logger = createLoggerFake();
    const collect = createCollect({ files: storeReady(), processes, clock: createClockFake(START, 30), logger, store: STORE, workspace: WORKSPACE, marker: MARKER, home: HOME });

    const summary = await collect([tickets, dashboards]);

    expect(summary).toEqual({
      ok: true,
      value: {
        ok: true,
        startedAt: START,
        endedAt: '2026-11-17T08:03:30.000Z',
        storeBusy: false,
        sources: [done('ask-marcel-office-sync'), done('tickets'), done('dashboards')],
        agentPlugins: [],
      },
    });
    expect(processes.started).toEqual([
      { command: ['ask-marcel-office-sync', 'update', '--out', STORE, '--keep-runs', '30'], cwd: WORKSPACE, timeoutMs: SYNC_LIMIT },
      { command: ['bun', 'tools/tickets.ts', '--since', '2d'], cwd: WORKSPACE, timeoutMs: PLUGIN_LIMIT },
      { command: ['bun', 'tools/dashboards.ts'], cwd: WORKSPACE, timeoutMs: PLUGIN_LIMIT },
    ]);
    expect(logger.calls).toEqual([{ level: 'info', event: 'collect.done', meta: { ok: true, done: 3, failed: 0 } }]);

    const itemsLeft = createProcessesFake({ [OFFICE_SYNC]: ok({ exitCode: 3, output: 'Mailbox: 40 converted, 2 failed.' }) });
    const again = await createCollect({
      files: storeReady(),
      processes: itemsLeft,
      clock: createClockFake(START, 30),
      logger: createLoggerFake(),
      store: STORE,
      workspace: WORKSPACE,
      marker: MARKER,
      home: HOME,
    })([]);

    expect(again).toEqual({
      ok: true,
      value: { ok: true, startedAt: START, endedAt: '2026-11-17T08:01:30.000Z', storeBusy: false, sources: [done('ask-marcel-office-sync')], agentPlugins: [] },
    });
  });

  it('a sign-in error from ask-marcel-office-sync marks the collect as failed, so that the cursor will not move', async () => {
    const output = 'Mailbox: started\nCalendar: not read\nfailed at sync: the sign-in is no longer valid, sign in again\n';
    const processes = createProcessesFake({ [OFFICE_SYNC]: ok({ exitCode: 1, output }) });
    const logger = createLoggerFake();

    const summary = await createCollect({
      files: storeReady(),
      processes,
      clock: createClockFake(START, 30),
      logger,
      store: STORE,
      workspace: WORKSPACE,
      marker: MARKER,
      home: HOME,
    })([tickets]);

    expect(summary).toEqual({
      ok: true,
      value: {
        ok: false,
        startedAt: START,
        endedAt: '2026-11-17T08:02:30.000Z',
        storeBusy: false,
        sources: [
          { source: 'ask-marcel-office-sync', status: 'failed', seconds: 30, reason: 'exit code 1: failed at sync: the sign-in is no longer valid, sign in again' },
          done('tickets'),
        ],
        agentPlugins: [],
      },
    });
    expect(logger.calls).toEqual([{ level: 'info', event: 'collect.done', meta: { ok: false, done: 1, failed: 1 } }]);
  });

  it('a script plugin that fails or passes its time limit is recorded as failed, and the other sources still run', async () => {
    const processes = createProcessesFake({
      'bun tools/tickets.ts --since 2d': ok({ exitCode: 2, output: 'cannot reach the database' }),
      'bun tools/dashboards.ts': err({ kind: 'timed-out', message: 'stopped after 900 seconds' }),
    });

    const summary = await createCollect({
      files: storeReady(),
      processes,
      clock: createClockFake(START, 30),
      logger: createLoggerFake(),
      store: STORE,
      workspace: WORKSPACE,
      marker: MARKER,
      home: HOME,
    })([tickets, dashboards, commits]);

    expect(summary).toEqual({
      ok: true,
      value: {
        ok: true,
        startedAt: START,
        endedAt: '2026-11-17T08:04:30.000Z',
        storeBusy: false,
        sources: [
          done('ask-marcel-office-sync'),
          { source: 'tickets', status: 'failed', seconds: 30, reason: 'exit code 2: cannot reach the database' },
          { source: 'dashboards', status: 'failed', seconds: 30, reason: 'stopped after 900 seconds' },
          done('commits'),
        ],
        agentPlugins: [],
      },
    });
  });

  it('an agent plugin is not started by collect, and it is listed for the agent of the skill', async () => {
    const processes = createProcessesFake();

    const summary = await createCollect({
      files: storeReady(),
      processes,
      clock: createClockFake(START, 30),
      logger: createLoggerFake(),
      store: STORE,
      workspace: WORKSPACE,
      marker: MARKER,
      home: HOME,
    })([transcripts, tickets]);

    expect(summary).toEqual({
      ok: true,
      value: {
        ok: true,
        startedAt: START,
        endedAt: '2026-11-17T08:02:30.000Z',
        storeBusy: false,
        sources: [done('ask-marcel-office-sync'), done('tickets')],
        agentPlugins: ['transcripts'],
      },
    });
    expect(processes.started.map((process) => process.command[0])).toEqual(['ask-marcel-office-sync', 'bun']);
  });

  it('a tool plugin is used for research only: collect does not start it, and it is not listed as an agent plugin', async () => {
    const processes = createProcessesFake();

    const summary = await createCollect({
      files: storeReady(),
      processes,
      clock: createClockFake(START, 30),
      logger: createLoggerFake(),
      store: STORE,
      workspace: WORKSPACE,
      marker: MARKER,
      home: HOME,
    })([cloudLogs, tickets]);

    expect(summary).toEqual({
      ok: true,
      value: { ok: true, startedAt: START, endedAt: '2026-11-17T08:02:30.000Z', storeBusy: false, sources: [done('ask-marcel-office-sync'), done('tickets')], agentPlugins: [] },
    });
    expect(processes.started.map((process) => process.command[0])).toEqual(['ask-marcel-office-sync', 'bun']);
  });

  it('a script plugin with timeout_minutes gets that time limit instead of 15 minutes', async () => {
    const processes = createProcessesFake();
    const commitsSlow: Plugin = {
      name: pluginNameUnsafe('code-commits'),
      kind: 'script',
      rules: '',
      run: 'bun --cwd C:/collectors sync-all.ts',
      timeoutMinutes: 60,
    };

    await createCollect({
      files: storeReady(),
      processes,
      clock: createClockFake(START, 30),
      logger: createLoggerFake(),
      store: STORE,
      workspace: WORKSPACE,
      marker: MARKER,
      home: HOME,
    })([commitsSlow, tickets]);

    expect(processes.started.map((process) => process.timeoutMs)).toEqual([SYNC_LIMIT, 3_600_000, PLUGIN_LIMIT]);
  });

  it('a collect on a store with no source is failed, the store is not set up, so that the cursor cannot move, and the plugins still run', async () => {
    const processes = createProcessesFake();
    const files = createFilesFake({
      entries: {
        [STORE]: [
          { name: '.sync-settings.json', isFolder: false, modifiedAt: START },
          { name: 'Picked', isFolder: true, modifiedAt: START },
        ],
      },
    });

    const summary = await createCollect({
      files,
      processes,
      clock: createClockFake(START, 30),
      logger: createLoggerFake(),
      store: STORE,
      workspace: WORKSPACE,
      marker: MARKER,
      home: HOME,
    })([tickets]);

    expect(summary).toEqual({
      ok: true,
      value: {
        ok: false,
        startedAt: START,
        endedAt: '2026-11-17T08:01:30.000Z',
        storeBusy: false,
        sources: [{ source: 'ask-marcel-office-sync', status: 'failed', seconds: 0, reason: 'the store is not set up: run store-setup first' }, done('tickets')],
        agentPlugins: [],
      },
    });
    expect(processes.started.map((process) => process.command[0])).toEqual(['bun']);
  });

  it('while a store sync runs, collect starts no ask-marcel-office-sync update, reports the store as busy, and the plugins still run', async () => {
    const running: StoreSync = {
      pid: 4242,
      startedAt: '2026-11-17T07:30:00.000Z',
      window: { since: '2026-11-03' },
      sources: ['--mailbox'],
      background: true,
      earlier: { firstDay: '2026-11-14', sources: ['Mailbox'] },
      end: null,
    };
    const processes = createProcessesFake({}, { running: [4242] });
    const files = createFilesFake({ texts: { [MARKER]: JSON.stringify(running) }, entries: { [STORE]: [{ name: 'Mailbox', isFolder: true, modifiedAt: START }] } });

    const summary = await createCollect({
      files,
      processes,
      clock: createClockFake(START, 30),
      logger: createLoggerFake(),
      store: STORE,
      workspace: WORKSPACE,
      marker: MARKER,
      home: HOME,
    })([tickets]);

    expect(summary).toEqual({
      ok: true,
      value: {
        ok: false,
        startedAt: START,
        endedAt: '2026-11-17T08:01:30.000Z',
        storeBusy: true,
        sources: [
          { source: 'ask-marcel-office-sync', status: 'busy', seconds: 0, reason: 'a store sync runs since 2026-11-17T07:30:00.000Z: the plan uses the store as it is' },
          done('tickets'),
        ],
        agentPlugins: [],
      },
    });
    expect(processes.started.map((process) => process.command[0])).toEqual(['bun']);

    // The same record with its process gone: the sync does not run, and collect starts ask-marcel-office-sync update.
    const gone = await createCollect({
      files,
      processes: createProcessesFake(),
      clock: createClockFake(START, 30),
      logger: createLoggerFake(),
      store: STORE,
      workspace: WORKSPACE,
      marker: MARKER,
      home: HOME,
    })([]);
    expect(gone.ok && gone.value.storeBusy).toBe(false);
    expect(gone.ok && gone.value.sources).toEqual([done('ask-marcel-office-sync')]);
  });

  it('a collect records its end time after the last source, so that done moves the cursor past each file that the collect wrote', async () => {
    // The clock moves 30 seconds at each read: the start, then the start and the end of each of the 2 sources, then the end.
    const summary = await createCollect({
      files: storeReady(),
      processes: createProcessesFake(),
      clock: createClockFake(START, 30),
      logger: createLoggerFake(),
      store: STORE,
      workspace: WORKSPACE,
      marker: MARKER,
      home: HOME,
    })([tickets]);

    expect(summary.ok && [summary.value.startedAt, summary.value.endedAt]).toEqual([START, '2026-11-17T08:02:30.000Z']);
  });

  it('collect splits run at runs of spaces, and double quotes keep one argument with its spaces', async () => {
    const processes = createProcessesFake();
    const quoted = script('quoted', '"C:/My Tools/sync.exe"   --since 2d --name="Team A" ""');
    const open = script('open', 'bun "tools/x.ts');

    const summary = await createCollect({
      files: storeReady(),
      processes,
      clock: createClockFake(START, 0),
      logger: createLoggerFake(),
      store: STORE,
      workspace: WORKSPACE,
      marker: MARKER,
      home: HOME,
    })([quoted, open]);

    expect(processes.started.map((process) => process.command)).toEqual([
      ['ask-marcel-office-sync', 'update', '--out', STORE, '--keep-runs', '30'],
      ['C:/My Tools/sync.exe', '--since', '2d', '--name=Team A', ''],
    ]);
    // A run that the parser would refuse is not started: the source is failed with the reason.
    expect(summary.ok && summary.value.sources.at(-1)).toEqual({ source: 'open', status: 'failed', seconds: 0, reason: 'run has a quote that is not closed' });
  });

  it('with a size limit, collect writes the keep list and prunes the store after a sync that is done, and never before', async () => {
    const setting = JSON.stringify({ days: 30, keepFolders: ['Waiting', 'Act now'] });
    const threads = `${JSON.stringify({ thread_id: 'thread-1', conversation_ids: ['AAQkAGI2TG93AAA='] })}\n`;
    const files = createFilesFake({
      texts: { [SETTING]: setting, [THREADS]: threads },
      entries: {
        [STORE]: [
          { name: '.sync-settings.json', isFolder: false, modifiedAt: START },
          { name: 'Mailbox', isFolder: true, modifiedAt: START },
        ],
      },
    });
    const processes = createProcessesFake();
    const collectWith = createCollect({
      files,
      processes,
      clock: createClockFake(START, 30),
      logger: createLoggerFake(),
      store: STORE,
      workspace: WORKSPACE,
      marker: MARKER,
      home: HOME,
    });

    const summary = await collectWith([tickets]);

    expect(summary.ok && summary.value.sources).toEqual([done('ask-marcel-office-sync'), done('prune'), done('tickets')]);
    expect(processes.started.map((run) => run.command)).toEqual([
      ['ask-marcel-office-sync', 'update', '--out', STORE, '--keep-runs', '30'],
      [
        'ask-marcel-office-sync',
        'prune',
        '--older-than',
        '30',
        '--prune-keep-folder',
        'Waiting',
        '--prune-keep-folder',
        'Act now',
        '--prune-keep-list',
        KEEP,
        '--out',
        STORE,
        '--keep-runs',
        '30',
      ],
      ['bun', 'tools/tickets.ts', '--since', '2d'],
    ]);
    expect(processes.started[1]?.timeoutMs).toBe(PLUGIN_LIMIT);
    expect(files.written[KEEP]).toBe('# The mail threads that have a context file: the prune keeps them. Written by ask-marcel collect.\n');
    expect(summary.ok && summary.value.ok).toBe(true);
  });

  it('no prune when the sync did not end well, when the store is busy, or with no setting; a prune that fails or cannot get its keep list is a failed source, and the store stays updated', async () => {
    const setting = JSON.stringify({ days: 30, keepFolders: [] });
    const store = {
      [STORE]: [
        { name: '.sync-settings.json', isFolder: false, modifiedAt: START },
        { name: 'Mailbox', isFolder: true, modifiedAt: START },
      ],
    };
    const collectOn = async (files: FilesFake, processes: ReturnType<typeof createProcessesFake>): Promise<Awaited<ReturnType<ReturnType<typeof createCollect>>>> =>
      createCollect({ files, processes, clock: createClockFake(START, 30), logger: createLoggerFake(), store: STORE, workspace: WORKSPACE, marker: MARKER, home: HOME })([]);

    const syncFailed = createProcessesFake({ [OFFICE_SYNC]: ok({ exitCode: 1, output: 'failed at listFolders: no token' }) });
    const afterFailure = await collectOn(createFilesFake({ texts: { [SETTING]: setting }, entries: store }), syncFailed);
    expect(syncFailed.started.map((run) => run.command[1])).toEqual(['update']);
    expect(afterFailure.ok && afterFailure.value.sources.map((source) => source.source)).toEqual(['ask-marcel-office-sync']);

    const busy = createProcessesFake({}, { running: [4242] });
    const sync: StoreSync = {
      pid: 4242,
      startedAt: '2026-11-17T07:00:00.000Z',
      sources: ['--mailbox'],
      window: { since: '2026-11-14' },
      background: true,
      earlier: null,
      end: null,
    };
    await collectOn(createFilesFake({ texts: { [SETTING]: setting, [MARKER]: JSON.stringify(sync) }, entries: store }), busy);
    expect(busy.started).toEqual([]);

    const noSetting = createProcessesFake();
    await collectOn(createFilesFake({ entries: store }), noSetting);
    expect(noSetting.started.map((run) => run.command[1])).toEqual(['update']);

    const pruneFails = createProcessesFake({
      [`ask-marcel-office-sync prune --older-than 30 --prune-keep-list ${KEEP} --out ${STORE} --keep-runs 30`]: ok({
        exitCode: 1,
        output: 'prune: the store is locked\nlocked by 1234',
      }),
    });
    const failedPrune = await collectOn(createFilesFake({ texts: { [SETTING]: setting }, entries: store }), pruneFails);
    expect(failedPrune.ok && failedPrune.value).toMatchObject({
      ok: true,
      sources: [done('ask-marcel-office-sync'), { source: 'prune', status: 'failed', reason: 'exit code 1: locked by 1234' }],
    });

    const itemsLeft = createProcessesFake({
      [`ask-marcel-office-sync prune --older-than 30 --prune-keep-list ${KEEP} --out ${STORE} --keep-runs 30`]: ok({ exitCode: 3, output: 'prune: 2 files stay' }),
    });
    const filesStay = await collectOn(createFilesFake({ texts: { [SETTING]: setting }, entries: store }), itemsLeft);
    expect(filesStay.ok && filesStay.value.sources).toEqual([done('ask-marcel-office-sync'), done('prune')]);

    const noList = createProcessesFake();
    const failedList = await collectOn(createFilesFake({ texts: { [SETTING]: setting, [THREADS]: 'not json\n' }, entries: store }), noList);
    expect(noList.started.map((run) => run.command[1])).toEqual(['update']);
    expect(failedList.ok && failedList.value.sources.at(-1)).toEqual({
      source: 'prune',
      status: 'failed',
      seconds: 0,
      reason: `line 1 of the thread index cannot be read (${THREADS}): no prune`,
    });

    const badSetting = createProcessesFake();
    const failedSetting = await collectOn(createFilesFake({ texts: { [SETTING]: '{"days": "thirty"}' }, entries: store }), badSetting);
    expect(badSetting.started.map((run) => run.command[1])).toEqual(['update']);
    expect(failedSetting.ok && failedSetting.value.sources.at(-1)).toEqual({
      source: 'prune',
      status: 'failed',
      seconds: 0,
      reason: `cannot read the prune setting in ${SETTING}: days must be a whole number from 1 to 36500`,
    });
  });
});
