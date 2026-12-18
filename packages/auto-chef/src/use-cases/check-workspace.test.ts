import { describe, expect, it } from 'bun:test';
import type { Plugin } from '../domain/plugin.ts';
import { pluginNameUnsafe } from '../domain/plugin.ts';
import { createClockFake } from '../test-helpers/clock-fake.ts';
import { createFilesFake } from '../test-helpers/files-fake.ts';
import type { FilesFakeSeed } from '../test-helpers/files-fake.ts';
import { createLoggerFake } from '../test-helpers/logger-fake.ts';
import { createToolsFake, packagedTool, toolOnPath } from '../test-helpers/tools-fake.ts';
import { createCheckWorkspace } from './check-workspace.ts';
import type { StoreSync } from '../domain/store-sync.ts';
import { createProcessesFake } from '../test-helpers/processes-fake.ts';

const MEMORY = '.auto-chef/memory';
const STORE = '.auto-chef/store';
const PLUGINS = '.auto-chef/plugins';
const NOW = '2026-11-30T08:00:00.000Z';
const MARKER = '.auto-chef/store-sync.json';
const HOME = '.auto-chef';
// The workspace folder of the working name before the first release.
const OLD_HOME = '.auto-claw';
const A_SOURCE = { [STORE]: [{ name: 'Mailbox', isFolder: true, modifiedAt: '2026-11-30T00:00:00.000Z' }] };
const ALL_TOOLS = ['decant', 'ask-marcel-office-auth', 'ask-marcel-office-read', 'ask-marcel-office-write'];
const FOUND = ALL_TOOLS.map((tool) => packagedTool(tool));
const WITH_RULES = { texts: { [`${MEMORY}/folder-rules.md`]: '# Folder rules\n- Invoices go to the finance folder.' }, entries: A_SOURCE };
const NO_PLUGINS = { plugins: [], invalid: [], research: [], rules: [], noProof: [] };

const linesOf = (count: number, line: (index: number) => string): string => Array.from({ length: count }, (_unused, index) => line(index + 1)).join('\n');

const folderRows = (count: number): string => {
  const rows = linesOf(count, (index) => `| Folder ${index} | no | mail | example |`);
  return `${rows}\n   \n \n`;
};

// The readiness of a workspace whose store keeps this `.decant.json`.
const keptOf = async (decant: string): Promise<unknown> => {
  const check = createCheckWorkspace({
    files: createFilesFake({ ...WITH_RULES, texts: { ...WITH_RULES.texts, [`${STORE}/.decant.json`]: decant } }),
    tools: createToolsFake(ALL_TOOLS),
    logger: createLoggerFake(),
    memoryFolder: MEMORY,
    storeFolder: STORE,
    pluginsFolder: PLUGINS,
    processes: createProcessesFake(),
    marker: MARKER,
    home: HOME,
    oldHome: OLD_HOME,
    clock: createClockFake(NOW, 0),
  });
  const readiness = await check(NO_PLUGINS);
  return readiness.ok && { ready: readiness.value.ready, keptSkip: readiness.value.store.keptSkip };
};

describe('checking that a workspace is ready for a run', () => {
  it('a workspace with its folder rules, valid plugins and the three tools installed is reported as ready', async () => {
    const logger = createLoggerFake();
    const check = createCheckWorkspace({
      files: createFilesFake(WITH_RULES),
      tools: createToolsFake(ALL_TOOLS),
      logger,
      memoryFolder: MEMORY,
      storeFolder: STORE,
      pluginsFolder: PLUGINS,
      processes: createProcessesFake(),
      marker: MARKER,
      home: HOME,
      oldHome: OLD_HOME,
      clock: createClockFake(NOW, 0),
    });

    const readiness = await check(NO_PLUGINS);

    expect(readiness).toEqual({
      ok: true,
      value: {
        ready: true,
        setUp: true,
        storeSetUp: true,
        storeSync: null,
        store: { megabytes: 0, pruneDays: null, keptSkip: [] },
        oldWorkspace: null,
        missingTools: [],
        tools: FOUND,
        missingMemory: [],
        invalidPlugins: [],
        overLimit: [],
        noProof: [],
        staleFollowUps: [],
        missingResearchTools: [],
      },
    });
    expect(logger.calls).toEqual([{ level: 'info', event: 'workspace.checked', meta: { ready: true, missingTools: 0, missingMemory: 0, invalidPlugins: 0 } }]);
  });

  it('a workspace with no folder-rules file is reported with the missing file, so that the skill asks the owner', async () => {
    const check = createCheckWorkspace({
      files: createFilesFake(),
      tools: createToolsFake(ALL_TOOLS),
      logger: createLoggerFake(),
      memoryFolder: MEMORY,
      storeFolder: STORE,
      pluginsFolder: PLUGINS,
      processes: createProcessesFake(),
      marker: MARKER,
      home: HOME,
      oldHome: OLD_HOME,
      clock: createClockFake(NOW, 0),
    });

    const readiness = await check(NO_PLUGINS);

    expect(readiness).toEqual({
      ok: true,
      value: {
        ready: false,
        setUp: true,
        storeSetUp: false,
        storeSync: null,
        store: { megabytes: 0, pruneDays: null, keptSkip: [] },
        oldWorkspace: null,
        missingTools: [],
        tools: FOUND,
        missingMemory: ['folder-rules.md'],
        invalidPlugins: [],
        overLimit: [],
        noProof: [],
        staleFollowUps: [],
        missingResearchTools: [],
      },
    });
  });

  it('a tool that is not installed, or whose lookup fails, is named as missing', async () => {
    const logger = createLoggerFake();
    const onlyDecant = createCheckWorkspace({
      files: createFilesFake(WITH_RULES),
      tools: createToolsFake(['decant']),
      logger,
      memoryFolder: MEMORY,
      storeFolder: STORE,
      pluginsFolder: PLUGINS,
      processes: createProcessesFake(),
      marker: MARKER,
      home: HOME,
      oldHome: OLD_HOME,
      clock: createClockFake(NOW, 0),
    });
    const noDecant = createCheckWorkspace({
      files: createFilesFake(WITH_RULES),
      tools: createToolsFake(ALL_TOOLS.slice(1, 3), [], ['ask-marcel-office-write']),
      logger: createLoggerFake(),
      memoryFolder: MEMORY,
      storeFolder: STORE,
      pluginsFolder: PLUGINS,
      processes: createProcessesFake(),
      marker: MARKER,
      home: HOME,
      oldHome: OLD_HOME,
      clock: createClockFake(NOW, 0),
    });

    expect(await onlyDecant(NO_PLUGINS)).toEqual({
      ok: true,
      value: {
        ready: false,
        setUp: true,
        storeSetUp: true,
        storeSync: null,
        store: { megabytes: 0, pruneDays: null, keptSkip: [] },
        oldWorkspace: null,
        missingTools: ['ask-marcel-office-auth', 'ask-marcel-office-read', 'ask-marcel-office-write'],
        tools: [packagedTool('decant')],
        missingMemory: [],
        invalidPlugins: [],
        overLimit: [],
        noProof: [],
        staleFollowUps: [],
        missingResearchTools: [],
      },
    });
    expect(await noDecant(NO_PLUGINS)).toEqual({
      ok: true,
      value: {
        ready: false,
        setUp: true,
        storeSetUp: true,
        storeSync: null,
        store: { megabytes: 0, pruneDays: null, keptSkip: [] },
        oldWorkspace: null,
        missingTools: ['decant', 'ask-marcel-office-write'],
        tools: [packagedTool('ask-marcel-office-auth'), packagedTool('ask-marcel-office-read')],
        missingMemory: [],
        invalidPlugins: [],
        overLimit: [],
        noProof: [],
        staleFollowUps: [],
        missingResearchTools: [],
      },
    });
    expect(logger.calls).toEqual([{ level: 'info', event: 'workspace.checked', meta: { ready: false, missingTools: 3, missingMemory: 0, invalidPlugins: 0 } }]);
  });

  it('an invalid plugin file is named with its reason, and the workspace is not ready', async () => {
    const check = createCheckWorkspace({
      files: createFilesFake(WITH_RULES),
      tools: createToolsFake(ALL_TOOLS),
      logger: createLoggerFake(),
      memoryFolder: MEMORY,
      storeFolder: STORE,
      pluginsFolder: PLUGINS,
      processes: createProcessesFake(),
      marker: MARKER,
      home: HOME,
      oldHome: OLD_HOME,
      clock: createClockFake(NOW, 0),
    });
    const invalid = [{ file: 'notes.md', reason: 'the file must start with a front matter block between two --- lines' }];

    const readiness = await check({ plugins: [], invalid, research: [], rules: [], noProof: [] });

    expect(readiness).toEqual({
      ok: true,
      value: {
        ready: false,
        setUp: true,
        storeSetUp: true,
        storeSync: null,
        store: { megabytes: 0, pruneDays: null, keptSkip: [] },
        oldWorkspace: null,
        missingTools: [],
        tools: FOUND,
        missingMemory: [],
        invalidPlugins: invalid,
        overLimit: [],
        noProof: [],
        staleFollowUps: [],
        missingResearchTools: [],
      },
    });
  });

  it('a research tool whose program is not on the PATH is named with its plugin, and the workspace stays ready for the daily run', async () => {
    const tool = (name: string, command: string | undefined): Plugin => ({ name: pluginNameUnsafe(name), kind: 'tool', command, rules: '## Research\n- Tools.' });
    const tickets: Plugin = { name: pluginNameUnsafe('tickets'), kind: 'script', rules: '', run: 'bun tools/tickets.ts' };
    const transcripts: Plugin = { name: pluginNameUnsafe('transcripts'), kind: 'agent', rules: '' };
    const plugins = {
      plugins: [tool('cloud-logs', 'cloudcli'), tickets, tool('database', 'bun'), transcripts, tool('crm', undefined)].map((plugin) => ({
        ...plugin,
        hash: 'aaaaaaaaaaaa',
        proof: null,
      })),
      invalid: [],
      research: [],
      rules: [],
      noProof: [],
    };
    const check = createCheckWorkspace({
      files: createFilesFake(WITH_RULES),
      tools: createToolsFake([...ALL_TOOLS, 'bun']),
      logger: createLoggerFake(),
      memoryFolder: MEMORY,
      storeFolder: STORE,
      pluginsFolder: PLUGINS,
      processes: createProcessesFake(),
      marker: MARKER,
      home: HOME,
      oldHome: OLD_HOME,
      clock: createClockFake(NOW, 0),
    });

    const readiness = await check(plugins);

    expect(readiness).toEqual({
      ok: true,
      value: {
        ready: true,
        setUp: true,
        storeSetUp: true,
        storeSync: null,
        store: { megabytes: 0, pruneDays: null, keptSkip: [] },
        oldWorkspace: null,
        missingTools: [],
        tools: FOUND,
        missingMemory: [],
        invalidPlugins: [],
        overLimit: [],
        noProof: [],
        staleFollowUps: [],
        missingResearchTools: [{ plugin: 'cloud-logs', command: 'cloudcli' }],
      },
    });
  });

  it('a folder with no .auto-chef folder is reported as not set up, with the missing folder-rules file, so that the skill starts its first-run questions', async () => {
    const check = createCheckWorkspace({
      files: createFilesFake({ missing: [MEMORY] }),
      tools: createToolsFake(ALL_TOOLS),
      logger: createLoggerFake(),
      memoryFolder: MEMORY,
      storeFolder: STORE,
      pluginsFolder: PLUGINS,
      processes: createProcessesFake(),
      marker: MARKER,
      home: HOME,
      oldHome: OLD_HOME,
      clock: createClockFake(NOW, 0),
    });

    const readiness = await check(NO_PLUGINS);

    expect(readiness).toEqual({
      ok: true,
      value: {
        ready: false,
        setUp: false,
        storeSetUp: false,
        storeSync: null,
        store: { megabytes: 0, pruneDays: null, keptSkip: [] },
        oldWorkspace: null,
        missingTools: [],
        tools: FOUND,
        missingMemory: ['folder-rules.md'],
        invalidPlugins: [],
        overLimit: [],
        noProof: [],
        staleFollowUps: [],
        missingResearchTools: [],
      },
    });
  });

  it('a memory file or a plugin file over its size limit is named with its size and its limit, and the workspace stays ready, so that phase 1 runs and the clean-up is the first question of phase 2', async () => {
    const KB = 1024;
    const small = Array.from({ length: 10 }, (_unused, index) => `p${index}.md`);
    const texts: Record<string, string> = {
      [`${MEMORY}/folder-rules.md`]: folderRows(51),
      [`${MEMORY}/feedback.md`]: 'x'.repeat(12 * KB + 1),
      [`${MEMORY}/mail-style.md`]: 'x'.repeat(10 * KB + 1),
      [`${MEMORY}/follow-ups.md`]: 'x'.repeat(8 * KB + 1),
      [`${MEMORY}/profile.md`]: 'é'.repeat(1537),
      [`${MEMORY}/decisions.md`]: 'x'.repeat(8 * KB + 1),
      [`${MEMORY}/key-dates.md`]: 'x'.repeat(6 * KB + 1),
      [`${PLUGINS}/big.md`]: 'x'.repeat(5 * KB + 1),
    };
    for (const name of small) texts[`${PLUGINS}/${name}`] = 'x'.repeat(4900);
    const checkWith = (seed: Record<string, string>, plugins: ReadonlyArray<string>): ReturnType<typeof createCheckWorkspace> =>
      createCheckWorkspace({
        files: createFilesFake({ texts: seed, entries: A_SOURCE, folders: { [PLUGINS]: plugins } }),
        tools: createToolsFake(ALL_TOOLS),
        logger: createLoggerFake(),
        memoryFolder: MEMORY,
        storeFolder: STORE,
        pluginsFolder: PLUGINS,
        processes: createProcessesFake(),
        marker: MARKER,
        home: HOME,
        oldHome: OLD_HOME,
        clock: createClockFake(NOW, 0),
      });

    const readiness = await checkWith(texts, ['big.md', ...small])(NO_PLUGINS);

    expect(readiness.ok && readiness.value.ready).toBe(true);
    expect(readiness.ok && readiness.value.overLimit).toEqual([
      { file: 'folder-rules.md', size: 51, limit: 50, unit: 'lines' },
      { file: 'feedback.md', size: 12 * KB + 1, limit: 12 * KB, unit: 'bytes' },
      { file: 'mail-style.md', size: 10 * KB + 1, limit: 10 * KB, unit: 'bytes' },
      { file: 'profile.md', size: 3074, limit: 3 * KB, unit: 'bytes' },
      { file: 'follow-ups.md', size: 8 * KB + 1, limit: 8 * KB, unit: 'bytes' },
      { file: 'decisions.md', size: 8 * KB + 1, limit: 8 * KB, unit: 'bytes' },
      { file: 'key-dates.md', size: 6 * KB + 1, limit: 6 * KB, unit: 'bytes' },
      { file: 'plugins/big.md', size: 5 * KB + 1, limit: 5 * KB, unit: 'bytes' },
      { file: 'plugins', size: 5 * KB + 1 + 49_000, limit: 50 * KB, unit: 'bytes' },
    ]);

    const atLimitTexts = {
      [`${MEMORY}/folder-rules.md`]: folderRows(50),
      [`${MEMORY}/feedback.md`]: 'x'.repeat(12 * KB),
      [`${MEMORY}/mail-style.md`]: 'x'.repeat(10 * KB),
      [`${MEMORY}/profile.md`]: 'é'.repeat(1536),
      [`${MEMORY}/follow-ups.md`]: 'x'.repeat(8 * KB),
      [`${MEMORY}/decisions.md`]: 'x'.repeat(8 * KB),
      [`${MEMORY}/key-dates.md`]: 'x'.repeat(6 * KB),
      ...Object.fromEntries(small.map((name) => [`${PLUGINS}/${name}`, 'x'.repeat(5 * KB)])),
    };
    // Ten plugin files of 5 KB each: each one at its limit, and the total at 50 KB.
    const atLimit = await checkWith(atLimitTexts, [...small, 'unreadable.md'])(NO_PLUGINS);

    expect(atLimit.ok && atLimit.value.overLimit).toEqual([]);
  });

  it('a store with no source is not set up: the workspace is not ready, so that the skill starts the store setup before the first collect', async () => {
    const decantFilesOnly = [
      { name: '.decant.json', isFolder: false, modifiedAt: '2026-11-30T00:00:00.000Z' },
      { name: '_archive', isFolder: true, modifiedAt: '2026-11-30T00:00:00.000Z' },
      { name: '_sync-report.md', isFolder: false, modifiedAt: '2026-11-30T00:00:00.000Z' },
      { name: 'Picked', isFolder: true, modifiedAt: '2026-11-30T00:00:00.000Z' },
      { name: '.cache', isFolder: true, modifiedAt: '2026-11-30T00:00:00.000Z' },
    ];
    const checkWith = (entries: Record<string, typeof decantFilesOnly>): ReturnType<typeof createCheckWorkspace> =>
      createCheckWorkspace({
        files: createFilesFake({ ...WITH_RULES, entries }),
        tools: createToolsFake(ALL_TOOLS),
        logger: createLoggerFake(),
        memoryFolder: MEMORY,
        storeFolder: STORE,
        pluginsFolder: PLUGINS,
        processes: createProcessesFake(),
        marker: MARKER,
        home: HOME,
        oldHome: OLD_HOME,
        clock: createClockFake(NOW, 0),
      });
    const notSetUp = {
      ready: false,
      setUp: true,
      storeSetUp: false,
      storeSync: null,
      store: { megabytes: 0, pruneDays: null, keptSkip: [] },
      oldWorkspace: null,
      missingTools: [],
      tools: FOUND,
      missingMemory: [],
      invalidPlugins: [],
      overLimit: [],
      noProof: [],
      staleFollowUps: [],
      missingResearchTools: [],
    };

    expect(await checkWith({ [STORE]: decantFilesOnly })(NO_PLUGINS)).toEqual({ ok: true, value: notSetUp });
    expect(await checkWith({})(NO_PLUGINS)).toEqual({ ok: true, value: notSetUp });
  });

  it('an open follow-up with a Since date older than 60 days is listed as stale, so that the owner closes it or keeps it, and check never closes it', async () => {
    const head = '| Since | Who | What | Chase on | Thread or chat | State |\n|:---|:---|:---|:---|:---|:---|';
    const rows = [
      '| 2026-09-01 | Sam Lee | Booking fix | 2026-09-10 | Mailbox/threads/a | open |',
      '| 2026-09-15 | Robin | Roadmap deck | 2026-10-01 | chat | chased 2026-11-01 |',
      '| 2026-08-01 | Chris | Rates | 2026-08-15 | mail | closed 2026-11-01 |',
      '| 2026-10-01 | Kim | Invoice | 2026-10-15 | mail | open |',
      '| soon | Pat | Badges | - | chat | open |',
    ];
    const seed = { texts: { ...WITH_RULES.texts, [`${MEMORY}/follow-ups.md`]: `# Follow-ups\n\n${head}\n${rows.join('\n')}\n` }, entries: A_SOURCE };
    const check = createCheckWorkspace({
      files: createFilesFake(seed),
      tools: createToolsFake(ALL_TOOLS),
      logger: createLoggerFake(),
      memoryFolder: MEMORY,
      storeFolder: STORE,
      pluginsFolder: PLUGINS,
      processes: createProcessesFake(),
      marker: MARKER,
      home: HOME,
      oldHome: OLD_HOME,
      clock: createClockFake(NOW, 0),
    });

    const readiness = await check(NO_PLUGINS);

    expect(readiness.ok && readiness.value.ready).toBe(true);
    expect(readiness.ok && readiness.value.staleFollowUps).toEqual([
      { since: '2026-09-01', row: rows[0] },
      { since: '2026-09-15', row: rows[1] },
    ]);
  });

  it('each tool is named with its path, its place, its version and the command that starts it, a tool of the package before the same tool on the PATH, so that the owner sees which copy a run starts', async () => {
    const check = createCheckWorkspace({
      files: createFilesFake(WITH_RULES),
      tools: createToolsFake(['decant', 'ask-marcel-office-auth'], ['ask-marcel-office-auth', 'ask-marcel-office-read', 'ask-marcel-office-write']),
      logger: createLoggerFake(),
      memoryFolder: MEMORY,
      storeFolder: STORE,
      pluginsFolder: PLUGINS,
      processes: createProcessesFake(),
      marker: MARKER,
      home: HOME,
      oldHome: OLD_HOME,
      clock: createClockFake(NOW, 0),
    });

    const readiness = await check(NO_PLUGINS);

    expect(readiness.ok && readiness.value.ready).toBe(true);
    expect(readiness.ok && readiness.value.tools).toEqual([
      { tool: 'decant', path: 'C:/auto-chef/bin/auto-chef.exe', place: 'package', version: '1.0.0', command: ['C:/auto-chef/bin/auto-chef.exe', 'tool', 'decant'] },
      packagedTool('ask-marcel-office-auth'),
      toolOnPath('ask-marcel-office-read'),
      { tool: 'ask-marcel-office-write', path: 'C:/tools/ask-marcel-office-write.exe', place: 'path', version: 'unknown', command: ['C:/tools/ask-marcel-office-write.exe'] },
    ]);
  });

  it('check reports the last store sync: running, done, or failed with the reason, also when its process is gone with no result', async () => {
    const sync: StoreSync = {
      pid: 4242,
      startedAt: '2026-11-30T07:00:00.000Z',
      window: { since: '2026-11-16' },
      sources: ['--mailbox', '--teams', 'all'],
      background: true,
      earlier: { firstDay: '2026-11-26', sources: ['Mailbox'] },
      end: null,
    };
    const storeSyncOf = async (record: StoreSync, running: ReadonlyArray<number>): Promise<unknown> => {
      const check = createCheckWorkspace({
        files: createFilesFake({ ...WITH_RULES, texts: { ...WITH_RULES.texts, [MARKER]: JSON.stringify(record) } }),
        tools: createToolsFake(ALL_TOOLS),
        logger: createLoggerFake(),
        memoryFolder: MEMORY,
        storeFolder: STORE,
        pluginsFolder: PLUGINS,
        processes: createProcessesFake({}, { running }),
        marker: MARKER,
        home: HOME,
        oldHome: OLD_HOME,
        clock: createClockFake(NOW, 0),
      });
      const readiness = await check(NO_PLUGINS);
      return readiness.ok ? readiness.value.storeSync : undefined;
    };
    const view = { background: true, startedAt: '2026-11-30T07:00:00.000Z', sources: ['--mailbox', '--teams', 'all'] };

    expect(await storeSyncOf(sync, [4242])).toEqual({ status: 'running', running: true, ...view, endedAt: null, exitCode: null, lastLine: '' });
    expect(await storeSyncOf(sync, [])).toEqual({
      status: 'failed',
      running: false,
      ...view,
      endedAt: null,
      exitCode: null,
      lastLine: 'the sync stopped with no result: its process is gone (a crash or a restart of the computer)',
    });
    const old = { ...sync, startedAt: '2026-11-30T03:00:00.000Z' };
    expect(await storeSyncOf(old, [4242])).toMatchObject({ status: 'failed', running: false, lastLine: 'the sync passed its limit of 4 hours with no result' });
    const ended = { ...sync, end: { endedAt: '2026-11-30T07:40:00.000Z', ok: true, exitCode: 3, lastLine: 'The run left 2 items behind.' } };
    expect(await storeSyncOf(ended, [])).toEqual({
      status: 'done',
      running: false,
      ...view,
      endedAt: '2026-11-30T07:40:00.000Z',
      exitCode: 3,
      lastLine: 'The run left 2 items behind.',
    });
  });

  it('a workspace whose data is still in the old folder .auto-claw/, with no .auto-chef/, is not ready and names the old folder, and nothing is copied or moved', async () => {
    const oldWorkspaceOf = async (missing: ReadonlyArray<string>): Promise<unknown> => {
      const files = createFilesFake({ ...WITH_RULES, missing });
      const check = createCheckWorkspace({
        files,
        tools: createToolsFake(ALL_TOOLS),
        logger: createLoggerFake(),
        memoryFolder: MEMORY,
        storeFolder: STORE,
        pluginsFolder: PLUGINS,
        processes: createProcessesFake(),
        marker: MARKER,
        home: HOME,
        oldHome: OLD_HOME,
        clock: createClockFake(NOW, 0),
      });
      const readiness = await check(NO_PLUGINS);
      expect([files.written, files.removed]).toEqual([{}, []]);
      return readiness.ok ? [readiness.value.ready, readiness.value.oldWorkspace] : undefined;
    };

    expect(await oldWorkspaceOf([HOME])).toEqual([false, OLD_HOME]);
    expect(await oldWorkspaceOf([])).toEqual([true, null]);
    expect(await oldWorkspaceOf([OLD_HOME])).toEqual([true, null]);
  });

  it('check reads no plugin file out of plugins/: a file in the old plugins-pending/ folder changes nothing, and check has no pendingPlugins key', async () => {
    const check = createCheckWorkspace({
      files: createFilesFake({ ...WITH_RULES, folders: { '.auto-chef/plugins-pending': ['team-goals.md', 'notes.md'] } }),
      tools: createToolsFake(ALL_TOOLS),
      logger: createLoggerFake(),
      memoryFolder: MEMORY,
      storeFolder: STORE,
      pluginsFolder: PLUGINS,
      processes: createProcessesFake(),
      marker: MARKER,
      home: HOME,
      oldHome: OLD_HOME,
      clock: createClockFake(NOW, 0),
    });

    const readiness = await check(NO_PLUGINS);

    expect(readiness.ok && Object.keys(readiness.value)).toEqual([
      'ready',
      'setUp',
      'storeSetUp',
      'storeSync',
      'store',
      'oldWorkspace',
      'missingTools',
      'tools',
      'missingMemory',
      'invalidPlugins',
      'overLimit',
      'noProof',
      'staleFollowUps',
      'missingResearchTools',
    ]);
    expect(readiness.ok && [readiness.value.ready, readiness.value.invalidPlugins]).toEqual([true, []]);
    // P7: a rule or agent plugin with no Proof line is a warning, and the workspace stays ready.
    const noProof = await check({ ...NO_PLUGINS, noProof: ['plan-copy'] });
    expect(noProof.ok && [noProof.value.ready, noProof.value.noProof]).toEqual([true, ['plan-copy']]);
  });

  it('check gives the size of the store in MB and the days of its size limit, and the size does not change ready', async () => {
    const checkWith = async (seed: FilesFakeSeed): Promise<unknown> => {
      const check = createCheckWorkspace({
        files: createFilesFake(seed),
        tools: createToolsFake(ALL_TOOLS),
        logger: createLoggerFake(),
        memoryFolder: MEMORY,
        storeFolder: STORE,
        pluginsFolder: PLUGINS,
        processes: createProcessesFake(),
        marker: MARKER,
        home: HOME,
        oldHome: OLD_HOME,
        clock: createClockFake(NOW, 0),
      });
      const readiness = await check(NO_PLUGINS);
      return readiness.ok && { ready: readiness.value.ready, store: readiness.value.store };
    };
    const big = { ...WITH_RULES, folderBytes: { [STORE]: 1_610_612_736 } };

    expect(await checkWith({ ...big, texts: { ...WITH_RULES.texts, [`${HOME}/store-prune.json`]: JSON.stringify({ days: 30, keepFolders: [] }) } })).toEqual({
      ready: true,
      store: { megabytes: 1536, pruneDays: 30, keptSkip: [] },
    });
    expect(await checkWith({ ...WITH_RULES, folderBytes: { [STORE]: 136_000_000 } })).toEqual({ ready: true, store: { megabytes: 129.7, pruneDays: null, keptSkip: [] } });
    // A store that cannot be measured, or a setting that cannot be read, gives null: check does not stop.
    expect(await checkWith({ ...big, failEntriesAt: [STORE], texts: { ...WITH_RULES.texts, [`${HOME}/store-prune.json`]: '{"days": 0}' } })).toMatchObject({
      store: { megabytes: null, pruneDays: null, keptSkip: [] },
    });
  });

  it('a prune skip that .decant.json keeps with a prune number is named, because the size limit then does not cover each source', async () => {
    expect(await keptOf(JSON.stringify({ sinceDays: 3, pruneDays: 30, pruneSkip: ['site', 'notebook', 'pages', 4] }))).toEqual({ ready: true, keptSkip: ['site', 'notebook'] });
    const allKinds = ['mailbox', 'calendar', 'todo', 'plan', 'site', 'loop', 'notebook', 'team', 'group', 'chats', 'archive', 'picked'];
    expect(await keptOf(JSON.stringify({ pruneDays: 30, pruneSkip: allKinds }))).toEqual({ ready: true, keptSkip: allKinds });
    // decant uses a kept skip only with a kept number.
    expect(await keptOf(JSON.stringify({ pruneSkip: ['site'] }))).toEqual({ ready: true, keptSkip: [] });
    expect(await keptOf(JSON.stringify({ pruneDays: 0, pruneSkip: ['site'] }))).toEqual({ ready: true, keptSkip: [] });
    expect(await keptOf(JSON.stringify({ pruneDays: 30, pruneSkip: 'site' }))).toEqual({ ready: true, keptSkip: [] });
    expect(await keptOf('{ not json')).toEqual({ ready: true, keptSkip: [] });
  });
});

type RulesCheck = false | { readonly ready: boolean; readonly invalid: string | undefined };

const checkRules = async (rules: string | undefined): Promise<RulesCheck> => {
  const texts = rules === undefined ? WITH_RULES.texts : { ...WITH_RULES.texts, [`${MEMORY}/reading-rules.md`]: rules };
  const check = createCheckWorkspace({
    files: createFilesFake({ ...WITH_RULES, texts }),
    tools: createToolsFake(ALL_TOOLS),
    logger: createLoggerFake(),
    memoryFolder: MEMORY,
    storeFolder: STORE,
    pluginsFolder: PLUGINS,
    processes: createProcessesFake(),
    marker: MARKER,
    home: HOME,
    oldHome: OLD_HOME,
    clock: createClockFake(NOW, 0),
  });
  const readiness = await check(NO_PLUGINS);
  return readiness.ok && { ready: readiness.value.ready, invalid: readiness.value.invalidReadingRules };
};
const table = (row: string): string => `# Reading rules\n\n| Kind | Match | Value | Why |\n|---|---|---|---|\n${row}\n`;

describe('checking the skip rules of the owner', () => {
  it('4.2.3 a rule with a kind that is not a kind: check names the line and the cause, and the workspace is not ready', async () => {
    expect(await checkRules(table('| mails | from | a@example.com | x |'))).toEqual({
      ready: false,
      invalid: 'reading-rules.md: line 5: the kind "mails" is not a kind (mail, group-mail, chat, channel, calendar, task, document, plugin, other)',
    });
  });

  it('4.2.4 a rule that skips a whole kind is refused', async () => {
    expect(await checkRules(table('| document | path starts | / | everything |'))).toEqual({
      ready: false,
      invalid: 'reading-rules.md: line 5: the value "/" skips too much: a rule cannot skip a whole kind',
    });
  });

  it('a good rule file, or no file, gives no problem', async () => {
    expect([await checkRules(table('| mail | from | noreply@example.com | notifications |')), await checkRules(undefined)]).toEqual([
      { ready: true, invalid: undefined },
      { ready: true, invalid: undefined },
    ]);
  });
});
