import { describe, expect, it } from 'bun:test';
import type { IndexedMessage } from '../domain/message-index.ts';
import { err, ok } from '../domain/result.ts';
import type { StoreSync } from '../domain/store-sync.ts';
import { createClockFake } from '../test-helpers/clock-fake.ts';
import { createFilesFake } from '../test-helpers/files-fake.ts';
import type { FilesFake, FilesFakeSeed } from '../test-helpers/files-fake.ts';
import { createLoggerFake } from '../test-helpers/logger-fake.ts';
import type { LoggerFake } from '../test-helpers/logger-fake.ts';
import { createProcessesFake } from '../test-helpers/processes-fake.ts';
import type { ProcessesFake } from '../test-helpers/processes-fake.ts';
import { createStoreFake } from '../test-helpers/store-fake.ts';
import type { FolderEntry } from './ports/files.ts';
import type { StoreSetup } from './store-setup.ts';
import { createStoreSetup } from './store-setup.ts';

const START = '2026-11-30T08:00:00.000Z';
const STORE = 'work/.marcel/store';
const WORKSPACE = 'work';
const MARKER = 'work/.marcel/store-sync.json';
const HOME = 'work/.marcel';
const SELF = ['C:/pkg/bin/ask-marcel.exe'];
const OWN_PID = 100;
const SOURCES = ['--mailbox', '--calendar', '--team', 'Operations', '--sites', 'all'];
const COMMAND = ['ask-marcel-office-sync', '--out', STORE, '--keep-runs', '30', '--since', '2026-11-01', '--yes', ...SOURCES];
const LIMIT = 14_400_000;

const folder = (name: string): FolderEntry => ({ name, isFolder: true, modifiedAt: START });
const mail = (utc: string): IndexedMessage => ({
  key: utc,
  utc,
  direction: 'received',
  from: 'Sam Lee',
  subject: 'Hello',
  folder: 'Inbox',
  flag: '',
  categories: [],
  importance: 'normal',
  note: 'Mailbox/a.md',
  to: [],
  position: '1/1',
});

// The record of the first sync of 3 days, which ended well.
const firstSync: StoreSync = {
  pid: 55,
  startedAt: '2026-11-29T08:00:00.000Z',
  window: { since: '2026-11-26' },
  sources: ['--mailbox', '--calendar', '--todo-lists', 'all', '--people', '--chats', 'all'],
  background: false,
  earlier: null,
  end: { endedAt: '2026-11-29T08:20:00.000Z', ok: true, exitCode: 0, lastLine: 'done' },
};
const json = (sync: StoreSync): string => `${JSON.stringify(sync, undefined, 2)}\n`;
const record = (files: { readonly written: Readonly<Record<string, string>> }): unknown => JSON.parse(files.written[MARKER] ?? 'null');

// A store set up by the first sync: mail, calendar, chats and one To Do list.
const SET_UP: FilesFakeSeed['entries'] = {
  [STORE]: [folder('Mailbox'), folder('Calendar'), folder('Chats'), folder('To Do'), folder('_archive'), { name: '.sync-settings.json', isFolder: false, modifiedAt: START }],
  [`${STORE}/To Do`]: [folder('Tasks'), folder('_meta')],
};

const setupOf = (
  processes: ProcessesFake,
  seed: FilesFakeSeed = {},
  messages: ReadonlyArray<IndexedMessage> = [],
  step = 600
): { readonly setup: StoreSetup; readonly files: FilesFake; readonly logger: LoggerFake } => {
  const files = createFilesFake(seed);
  const logger = createLoggerFake();
  const reader = createStoreFake({ indexes: { [`${STORE}/Mailbox/_meta/messages.jsonl`]: messages } });
  const setup = createStoreSetup({
    processes,
    files,
    reader,
    clock: createClockFake(START, step),
    logger,
    store: STORE,
    workspace: WORKSPACE,
    marker: MARKER,
    home: HOME,
    pid: OWN_PID,
    self: SELF,
  });
  return { setup, files, logger };
};

describe('setting up the ask-marcel-office-sync store at the first start', () => {
  it('store-setup starts the first ask-marcel-office-sync sync of the sources and from the day that the owner chose, and reports its end', async () => {
    const processes = createProcessesFake({
      [COMMAND.join(' ')]: ok({ exitCode: 3, output: 'Mailbox: 120 converted, 2 failed.\nCalendar: 40 converted.\nThe run left 2 items behind.\n' }),
    });
    const { setup, files, logger } = setupOf(processes);

    const summary = await setup.wait({ since: '2026-11-01' }, SOURCES);

    expect(summary).toEqual({ ok: true, value: { ok: true, startedAt: START, seconds: 600, since: '2026-11-01', sources: SOURCES, lastLine: 'The run left 2 items behind.' } });
    expect(processes.started).toEqual([{ command: COMMAND, cwd: WORKSPACE, timeoutMs: LIMIT }]);
    expect(logger.calls).toEqual([{ level: 'info', event: 'store.setup', meta: { ok: true, sources: 6 } }]);
    // The record names this process while ask-marcel-office-sync runs, and the end of the sync after it.
    expect(record(files)).toEqual({
      pid: OWN_PID,
      startedAt: START,
      window: { since: '2026-11-01' },
      sources: SOURCES,
      background: false,
      earlier: null,
      end: { endedAt: '2026-11-30T08:10:00.000Z', ok: true, exitCode: 3, lastLine: 'The run left 2 items behind.' },
    });

    const stopped = createProcessesFake({ [COMMAND.join(' ')]: ok({ exitCode: 1, output: 'failed at sync: the sign-in is no longer valid, sign in again\n' }) });
    const failed = await setupOf(stopped).setup.wait({ since: '2026-11-01' }, SOURCES);

    expect(failed.ok && failed.value.ok).toBe(false);
    expect(failed.ok && failed.value.lastLine).toBe('failed at sync: the sign-in is no longer valid, sign in again');
  });

  it('with a window of n days, store-setup gives ask-marcel-office-sync --since-days and reports the count, not a day', async () => {
    const sources = ['--mailbox', '--chats', 'all'];
    const command = ['ask-marcel-office-sync', '--out', STORE, '--keep-runs', '30', '--since-days', '14', '--yes', ...sources];
    const processes = createProcessesFake({ [command.join(' ')]: ok({ exitCode: 0, output: 'Chats: 12 converted.\n' }) });

    const setup = await setupOf(processes, {}, [], 60).setup.wait({ sinceDays: 14 }, sources);

    expect(setup).toEqual({ ok: true, value: { ok: true, startedAt: START, seconds: 60, sinceDays: 14, sources, lastLine: 'Chats: 12 converted.' } });
    expect(processes.started).toEqual([{ command, cwd: WORKSPACE, timeoutMs: LIMIT }]);
  });

  it('when the end cannot be written, store-setup still reports the sync and logs it: the record then reads as a sync with no result', async () => {
    const processes = createProcessesFake();
    const { setup, files, logger } = setupOf(processes);
    let writes = 0;
    const failsSecond = {
      ...files,
      writeText: async (path: string, text: string) => {
        writes += 1;
        return writes === 2 ? err({ kind: 'write-failed' as const, path, message: `cannot write ${path}` }) : files.writeText(path, text);
      },
    };
    const kept = createStoreSetup({
      processes,
      files: failsSecond,
      reader: createStoreFake(),
      clock: createClockFake(START, 0),
      logger,
      store: STORE,
      workspace: WORKSPACE,
      marker: MARKER,
      home: HOME,
      pid: OWN_PID,
      self: SELF,
    });

    const summary = await kept.wait({ since: '2026-11-01' }, ['--mailbox']);

    expect(summary.ok && summary.value.ok).toBe(true);
    expect(record(files)).toMatchObject({ pid: OWN_PID, end: null });
    expect(logger.calls.at(-1)).toEqual({ level: 'warn', event: 'store-sync.unkept', meta: { cause: 'write-failed' } });
    expect(setup).toBeDefined();
  });

  it('a record that cannot be written stops store-setup before ask-marcel-office-sync starts', async () => {
    const processes = createProcessesFake();

    const setup = await setupOf(processes, { failWriteAt: [MARKER] }).setup.wait({ since: '2026-11-01' }, SOURCES);

    expect(setup).toEqual({ ok: false, error: { step: 'writeStoreSync', cause: 'write-failed', message: `cannot write ${MARKER}` } });
    expect(processes.started).toEqual([]);
  });
});

describe('extending the store in the background', () => {
  const SMALL = ['--mailbox', '--calendar', '--todo-lists', 'all', '--people', '--chats', 'all'];

  it('store-setup --background starts the sync as a new process of ask-marcel, records it, and returns at once', async () => {
    const processes = createProcessesFake({}, { startWith: ok(4242) });
    const { setup, files } = setupOf(processes, { texts: { [MARKER]: json(firstSync) }, entries: SET_UP }, [mail('2026-11-27T09:00:00Z')]);

    const started = await setup.background({ since: '2026-11-16' }, [...SMALL, '--teams', 'all']);

    expect(started).toEqual({ ok: true, value: { background: true, pid: 4242, startedAt: START, since: '2026-11-16', sources: [...SMALL, '--teams', 'all'], marker: MARKER } });
    expect(processes.started).toEqual([]);
    expect(processes.detached).toEqual([
      {
        command: [...SELF, 'store-setup', '--workspace', WORKSPACE, '--store', STORE, '--since', '2026-11-16', ...SMALL, '--teams', 'all', '--sync-child', START],
        cwd: WORKSPACE,
      },
    ]);
    // The earlier window is the window of the first sync, and the sources are the folders of the store then.
    expect(record(files)).toEqual({
      pid: 4242,
      startedAt: START,
      window: { since: '2026-11-16' },
      sources: [...SMALL, '--teams', 'all'],
      background: true,
      earlier: { firstDay: '2026-11-26', sources: ['Mailbox', 'Calendar', 'Chats', 'To Do/Tasks'] },
      end: null,
    });
  });

  it('with no record of an earlier sync, the day of the oldest message stands for the first day of the earlier window', async () => {
    const processes = createProcessesFake();
    const { setup, files } = setupOf(processes, { entries: { [STORE]: [folder('Mailbox')] } }, [
      mail('2026-11-28T09:00:00Z'),
      mail('2026-11-27T23:00:00Z'),
      mail('2026-11-29T07:00:00Z'),
    ]);

    await setup.background({ sinceDays: 14 }, SMALL);

    expect(record(files)).toMatchObject({ window: { sinceDays: 14 }, earlier: { firstDay: '2026-11-27', sources: ['Mailbox'] } });
  });

  it('after a sync that did not end well, the next sync keeps the earlier window of that sync', async () => {
    const crashed: StoreSync = { ...firstSync, pid: 77, background: true, window: { since: '2026-11-16' }, earlier: { firstDay: '2026-11-26', sources: ['Mailbox'] }, end: null };
    const { setup, files } = setupOf(createProcessesFake(), { texts: { [MARKER]: json(crashed) }, entries: SET_UP });

    await setup.background({ since: '2026-11-16' }, SMALL);

    expect(record(files)).toMatchObject({ earlier: { firstDay: '2026-11-26', sources: ['Mailbox'] } });
  });

  it('a process that does not start is recorded as a failed sync, and store-setup stops', async () => {
    const processes = createProcessesFake({}, { startWith: err({ kind: 'not-started', message: 'no such program' }) });
    const { setup, files } = setupOf(processes, { entries: SET_UP }, [], 0);

    const started = await setup.background({ since: '2026-11-16' }, SMALL);

    expect(started).toEqual({ ok: false, error: { step: 'startSync', cause: 'not-started', message: 'no such program' } });
    expect(record(files)).toMatchObject({ pid: OWN_PID, end: { endedAt: START, ok: false, exitCode: null, lastLine: 'no such program' } });
  });
});

describe('one store sync at a time', () => {
  const running: StoreSync = { ...firstSync, pid: 4242, startedAt: '2026-11-30T06:00:00.000Z', background: true, end: null };
  const REFUSED = {
    ok: false as const,
    error: {
      step: 'store-setup',
      cause: 'sync-running',
      message: 'a store sync runs since 2026-11-30T06:00:00.000Z (process 4242): wait for its end (check gives storeSync), then run store-setup again',
    },
  };

  it('while a sync runs, a second store-setup is refused, in the background or not', async () => {
    const processes = createProcessesFake({}, { running: [4242] });
    const { setup, files } = setupOf(processes, { texts: { [MARKER]: json(running) }, entries: SET_UP });

    expect(await setup.wait({ since: '2026-11-16' }, ['--mailbox'])).toEqual(REFUSED);
    expect(await setup.background({ since: '2026-11-16' }, ['--mailbox'])).toEqual(REFUSED);
    expect([processes.started, processes.detached, files.written]).toEqual([[], [], {}]);
  });

  it('a sync whose process is gone with no result (a crash, a restart) does not run, so a new sync starts', async () => {
    const processes = createProcessesFake();
    const { setup } = setupOf(processes, { texts: { [MARKER]: json(running) }, entries: SET_UP });

    const started = await setup.background({ since: '2026-11-16' }, ['--mailbox']);

    expect(started.ok).toBe(true);
    expect(processes.detached).toHaveLength(1);
  });

  it('a sync with no result after its limit of 4 hours does not run, also when its process id names another program', async () => {
    const old: StoreSync = { ...running, startedAt: '2026-11-30T03:49:00.000Z' };
    const processes = createProcessesFake({}, { running: [4242] });

    const started = await setupOf(processes, { texts: { [MARKER]: json(old) }, entries: SET_UP }).setup.wait({ since: '2026-11-16' }, ['--mailbox']);

    expect(started.ok).toBe(true);
    const recent: StoreSync = { ...running, startedAt: '2026-11-30T03:51:00.000Z' };
    expect(await setupOf(processes, { texts: { [MARKER]: json(recent) } }).setup.wait({ since: '2026-11-16' }, ['--mailbox'])).toEqual({
      ...REFUSED,
      error: { ...REFUSED.error, message: REFUSED.error.message.replace('06:00', '03:51') },
    });
  });

  it('a record that cannot be read is no sync: it is logged, and a new sync replaces it', async () => {
    const { setup, logger } = setupOf(createProcessesFake(), { texts: { [MARKER]: '{"pid": "x"}' } });

    const replaced = await setup.wait({ since: '2026-11-16' }, ['--mailbox']);
    expect(replaced.ok).toBe(true);
    expect(logger.calls[0]).toEqual({ level: 'warn', event: 'store-sync.unreadable', meta: { cause: 'invalid' } });
    const unreadable = setupOf(createProcessesFake(), { failReadAt: [MARKER] });
    const again = await unreadable.setup.wait({ since: '2026-11-16' }, ['--mailbox']);
    expect(again.ok).toBe(true);
    expect(unreadable.logger.calls[0]).toEqual({ level: 'warn', event: 'store-sync.unreadable', meta: { cause: 'read-failed' } });
  });
});

describe('the background process of a sync', () => {
  const sources = ['--mailbox', '--teams', 'all'];
  const command = ['ask-marcel-office-sync', '--out', STORE, '--keep-runs', '30', '--since', '2026-11-16', '--yes', ...sources];
  const started: StoreSync = {
    pid: 4242,
    startedAt: START,
    window: { since: '2026-11-16' },
    sources,
    background: true,
    earlier: { firstDay: '2026-11-26', sources: ['Mailbox'] },
    end: null,
  };

  it('runs ask-marcel-office-sync with the limit of 4 hours and writes the end into the record of its sync', async () => {
    const processes = createProcessesFake({ [command.join(' ')]: ok({ exitCode: 0, output: 'Teams: 300 converted.\n' }) });
    const files = createFilesFake({ texts: { [MARKER]: json(started) } });
    const setup = createStoreSetup({
      processes,
      files,
      reader: createStoreFake(),
      clock: createClockFake('2026-11-30T08:00:01.000Z', 3600),
      logger: createLoggerFake(),
      store: STORE,
      workspace: WORKSPACE,
      marker: MARKER,
      home: HOME,
      pid: 4242,
      self: SELF,
    });

    const summary = await setup.child({ since: '2026-11-16' }, sources, START);

    expect(summary.ok && summary.value.ok).toBe(true);
    expect(processes.started).toEqual([{ command, cwd: WORKSPACE, timeoutMs: LIMIT }]);
    expect(record(files)).toEqual({ ...started, end: { endedAt: '2026-11-30T09:00:01.000Z', ok: true, exitCode: 0, lastLine: 'Teams: 300 converted.' } });
  });

  it('an ask-marcel-office-sync stopped at the limit ends the sync as failed, with no exit code', async () => {
    const processes = createProcessesFake({ [command.join(' ')]: err({ kind: 'timed-out', message: 'stopped after 14400 seconds' }) });
    const { setup, files } = setupOf(processes, { texts: { [MARKER]: json(started) } }, [], 0);

    await setup.child({ since: '2026-11-16' }, sources, START);

    expect(record(files)).toEqual({ ...started, pid: OWN_PID, end: { endedAt: START, ok: false, exitCode: null, lastLine: 'stopped after 14400 seconds' } });
  });

  it('with no record (the start did not write it yet), it writes a whole record; a record of another sync stays as it is', async () => {
    const { setup, files } = setupOf(createProcessesFake(), {}, [], 0);

    await setup.child({ since: '2026-11-16' }, sources, START);

    expect(record(files)).toEqual({ ...started, pid: OWN_PID, earlier: null, end: { endedAt: START, ok: true, exitCode: 0, lastLine: '' } });
    const other = setupOf(createProcessesFake(), { texts: { [MARKER]: json({ ...started, startedAt: '2026-11-30T09:00:00.000Z' }) } });
    await other.setup.child({ since: '2026-11-16' }, sources, START);
    expect(other.files.written).toEqual({});
    expect(other.logger.calls.at(-1)).toEqual({ level: 'warn', event: 'store-sync.replaced', meta: { startedAt: START } });
  });

  it('with a size limit, store-setup never asks for a window that reaches before the limit: the prune would delete it again', async () => {
    // 30 days before 2026-11-30: the limit day is 2026-10-31.
    const limit = { texts: { [`${HOME}/store-prune.json`]: JSON.stringify({ days: 30, keepFolders: [] }) } };
    const windowOf = async (window: { readonly since: string } | { readonly sinceDays: number }): Promise<ReadonlyArray<string>> => {
      const processes = createProcessesFake();
      await setupOf(processes, limit).setup.wait(window, ['--mailbox']);
      return processes.started[0]?.command.slice(5, 7) ?? [];
    };

    expect(await windowOf({ since: '2026-10-01' })).toEqual(['--since', '2026-10-31']);
    expect(await windowOf({ since: 'all' })).toEqual(['--since', '2026-10-31']);
    expect(await windowOf({ sinceDays: 60 })).toEqual(['--since-days', '30']);
    expect(await windowOf({ since: '2026-11-01' })).toEqual(['--since', '2026-11-01']);
    expect(await windowOf({ sinceDays: 14 })).toEqual(['--since-days', '14']);

    const processes = createProcessesFake();
    const { setup } = setupOf(processes, limit);
    const started = await setup.background({ since: '2026-09-01' }, ['--sites', 'all']);
    expect(started.ok && 'since' in started.value && started.value.since).toBe('2026-10-31');
    const startedAt = started.ok ? started.value.startedAt : '';
    expect(processes.detached[0]?.command).toEqual([
      ...SELF,
      'store-setup',
      '--workspace',
      WORKSPACE,
      '--store',
      STORE,
      '--since',
      '2026-10-31',
      '--sites',
      'all',
      '--sync-child',
      startedAt,
    ]);

    const unread = await setupOf(createProcessesFake(), { texts: { [`${HOME}/store-prune.json`]: '{"days": -1}' } }).setup.wait({ since: '2026-11-01' }, ['--mailbox']);
    expect(unread).toEqual({
      ok: false,
      error: {
        step: 'readPruneSetting',
        cause: 'invalid-setting',
        message: `cannot read the prune setting in ${HOME}/store-prune.json: days must be a whole number from 1 to 36500`,
      },
    });
  });
});
