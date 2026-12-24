import { ok } from '../domain/result.ts';
import type { StoreSync } from '../domain/store-sync.ts';
import { createClockFake } from './clock-fake.ts';
import { createFilesFake } from './files-fake.ts';
import type { FilesFake } from './files-fake.ts';
import { createLoggerFake } from './logger-fake.ts';
import { createProcessesFake } from './processes-fake.ts';
import type { ProcessesFake } from './processes-fake.ts';
import { createStoreFake } from './store-fake.ts';
import { createToolsFake } from './tools-fake.ts';
import type { Readiness } from '../use-cases/check-workspace.ts';
import { createCheckWorkspace } from '../use-cases/check-workspace.ts';
import { createCollect } from '../use-cases/collect.ts';
import type { StoreSetup, StoreSetupSummary } from '../use-cases/store-setup.ts';
import { createStoreSetup } from '../use-cases/store-setup.ts';

// A workspace whose store has only a part of what the set-ups asked for.
export const HOME = 'work/.marcel';
export const STORE = `${HOME}/store`;
export const MARKER = `${HOME}/store-sync.json`;
export const INDEX = `${STORE}/Mailbox/_meta/messages.jsonl`;
export const CHOSEN = `${STORE}/.chosen-sources.json`;
export const ASKED = `${HOME}/first-copy.json`;
export const NOW = '2026-11-30T08:00:00.000Z';
export const FIRST = ['--mailbox', '--calendar', '--todo-lists', 'all', '--chats', 'all'];
export const SET_UP = `ask-marcel-office-sync --out ${STORE} --keep-runs 30 --since-days 3 --yes ${FIRST.join(' ')}`;
export const UPDATE = `ask-marcel-office-sync update --out ${STORE} --keep-runs 30`;
export const AGAIN = 'Microsoft is busy. Ask Marcel tries again by itself.';
export const NEXT = 'Ask Marcel did not come to it yet. It goes on by itself.';

export const end = { endedAt: '2026-11-29T08:20:00.000Z', ok: false, exitCode: 1, lastLine: 'failed at listEvents: HTTP 429' };
export const first: StoreSync = { pid: 55, startedAt: '2026-11-29T08:00:00.000Z', window: { sinceDays: 3 }, sources: FIRST, background: false, earlier: null, end };
export const later: StoreSync = { ...first, sources: ['--notebooks', 'all'], earlier: { firstDay: '2026-11-26', sources: ['Mailbox'] } };

export type Chosen = { readonly sources?: ReadonlyArray<unknown>; readonly asked?: ReadonlyArray<unknown> };
export const chosenText = ({ sources = [], asked = [] }: Chosen): string => JSON.stringify({ version: 1, sources, asked });

export type Seed = {
  readonly folders?: ReadonlyArray<string>;
  readonly chosen?: string;
  readonly sync?: StoreSync;
  readonly missing?: ReadonlyArray<string>;
  readonly texts?: Readonly<Record<string, string>>;
};

export const diskOf = ({ folders = [], chosen, sync, missing = [], texts = {} }: Seed): FilesFake =>
  createFilesFake({
    entries: { [STORE]: folders.map((name) => ({ name, isFolder: true, modifiedAt: NOW })) },
    texts: {
      [`${HOME}/memory/folder-rules.md`]: '# Folder rules',
      ...(chosen !== undefined && { [CHOSEN]: chosen }),
      ...(sync !== undefined && { [MARKER]: `${JSON.stringify(sync)}\n` }),
      ...texts,
    },
    missing: ['work/.auto-chef', ...missing],
  });

export const deps = (files: FilesFake, processes: ProcessesFake) =>
  ({ files, processes, logger: createLoggerFake(), clock: createClockFake(NOW, 0), store: STORE, workspace: 'work', marker: MARKER, home: HOME }) as const;

export const TOOLS = ['ask-marcel-office-sync', 'ask-marcel-office-auth', 'ask-marcel-office-read', 'ask-marcel-office-write'];
export const checked = async (files: FilesFake): Promise<Pick<Readiness, 'ready' | 'storeSetUp' | 'notCopied'> | undefined> => {
  const folders = { memoryFolder: `${HOME}/memory`, storeFolder: STORE, pluginsFolder: `${HOME}/plugins`, oldHome: 'work/.auto-chef' };
  const check = createCheckWorkspace({ ...deps(files, createProcessesFake()), ...folders, tools: createToolsFake(TOOLS) });
  const read = await check({ plugins: [], invalid: [], research: [], rules: [], noProof: [] });
  return read.ok ? { ready: read.value.ready, storeSetUp: read.value.storeSetUp, ...(read.value.notCopied !== undefined && { notCopied: read.value.notCopied }) } : undefined;
};

export const setUp = async (files: FilesFake, exitCode: number, output: string): Promise<StoreSetupSummary | undefined> => {
  const processes = createProcessesFake({ [SET_UP]: ok({ exitCode, output }) });
  const summary = await createStoreSetup({ ...deps(files, processes), reader: createStoreFake({}), pid: 100, self: ['ask-marcel'] }).wait({ sinceDays: 3 }, FIRST);
  return summary.ok ? summary.value : undefined;
};

export const collectOn = async (files: FilesFake, outcomes: Parameters<typeof createProcessesFake>[0] = {}): Promise<ReadonlyArray<string>> => {
  const processes = createProcessesFake(outcomes);
  await createCollect(deps(files, processes))([]);
  return processes.started.map(({ command }) => command.join(' '));
};

export const setupOf = (files: FilesFake, outcomes: Parameters<typeof createProcessesFake>[0] = {}): StoreSetup =>
  createStoreSetup({ ...deps(files, createProcessesFake(outcomes)), reader: createStoreFake({}), pid: 100, self: ['ask-marcel'] });
export const namesOf = async (files: FilesFake): Promise<ReadonlyArray<string>> => {
  const read = await checked(files);
  return read?.notCopied?.map(({ source }) => source) ?? [];
};

export const markOf = (...waiting: ReadonlyArray<ReadonlyArray<string>>): string => `${JSON.stringify({ waiting, settled: first.startedAt })}\n`;
export const askOf = (flags: string): string => `ask-marcel-office-sync --out ${STORE} --keep-runs 30 --yes ${flags}`;
