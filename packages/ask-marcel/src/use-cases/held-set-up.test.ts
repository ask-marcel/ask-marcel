import { describe, expect, it } from 'bun:test';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { err, ok } from '../domain/result.ts';
import type { SyncWindow } from '../domain/store-sync.ts';
import { createClockFake } from '../test-helpers/clock-fake.ts';
import { createFilesFake } from '../test-helpers/files-fake.ts';
import type { FilesFake } from '../test-helpers/files-fake.ts';
import { createLoggerFake } from '../test-helpers/logger-fake.ts';
import { createProcessesFake } from '../test-helpers/processes-fake.ts';
import { createStoreFake } from '../test-helpers/store-fake.ts';
import { createToolsFake } from '../test-helpers/tools-fake.ts';
import { createCheckWorkspace } from './check-workspace.ts';
import { createCollect } from './collect.ts';
import type { Processes, ProcessRun } from './ports/processes.ts';
import type { SetUpAgain } from './set-up-again.ts';
import type { StoreSetup } from './store-setup.ts';
import { createStoreSetup } from './store-setup.ts';

// "Go back 30 days" on a whole store that starts at `KEPT`. The sync tool keeps a new first day before it copies something.
const HOME = 'work/.marcel';
const STORE = `${HOME}/store`;
const SETTINGS = `${STORE}/.sync-settings.json`;
const OFFER = `${HOME}/set-up-again.json`;
const NOW = '2026-11-30T08:00:00.000Z';
const SOURCES = ['--mailbox', '--calendar'];
const KEPT = '2026-11-27';
const OLDER = '2026-10-31';
const PID = 100;
// Another sync that runs in the store.
const OTHER = 777;
const LOCK = `${STORE}/.sync.lock`;

const store = (kept: SyncWindow): FilesFake =>
  createFilesFake({
    texts: {
      [`${HOME}/memory/folder-rules.md`]: '# Folder rules',
      [SETTINGS]: JSON.stringify(kept),
      [`${STORE}/Mailbox/_meta/messages.jsonl`]: '',
    },
    entries: { [STORE]: ['Mailbox', 'Calendar'].map((name) => ({ name, isFolder: true, modifiedAt: NOW })) },
  });

// The fake only lists what the code removes, and says that each path exists. Here a removed file is gone, and the offer is there
// only after somebody wrote it.
const disk = (kept?: SyncWindow): FilesFake => {
  const files = store(kept ?? { since: KEPT });
  const isGone = (path: string): boolean => files.removed.includes(path);
  return {
    ...files,
    readText: async (path) => (isGone(path) ? err({ kind: 'not-found', path, message: `no ${path}` }) : files.readText(path)),
    exists: async (path) => (isGone(path) || (path === OFFER && files.written[OFFER] === undefined) ? ok(false) : files.exists(path)),
  };
};

type Run = Awaited<ReturnType<Processes['run']>>;
const ended = (exitCode: number, output: string): Run => ok<ProcessRun>({ exitCode, output });
const HELD = ended(4, 'in use');

// The programs of a run: each sync ends with `run`, and `keeps` is what the sync tool writes first.
const programs = (files: FilesFake, run: Run, keeps?: SyncWindow, running: ReadonlyArray<number> = []): Processes => ({
  ...createProcessesFake({}, { running }),
  run: async () => {
    if (keeps !== undefined) await files.writeText(SETTINGS, JSON.stringify(keeps));
    return run;
  },
});

const depsOf = (files: FilesFake, processes: Processes, now = NOW) =>
  ({ files, processes, logger: createLoggerFake(), clock: createClockFake(now, 0), store: STORE, workspace: 'work', marker: `${HOME}/store-sync.json`, home: HOME }) as const;

const offered = async (files: FilesFake, processes: Processes, now = NOW): Promise<SetUpAgain | undefined> => {
  const folders = { memoryFolder: `${HOME}/memory`, storeFolder: STORE, pluginsFolder: `${HOME}/plugins`, oldHome: 'work/old' };
  const check = createCheckWorkspace({ ...depsOf(files, processes, now), ...folders, tools: createToolsFake([]) });
  const readiness = await check({ plugins: [], invalid: [], research: [], rules: [], noProof: [] });
  return readiness.ok ? readiness.value.setUpAgain : undefined;
};

const setUpOn = (files: FilesFake, processes: Processes): StoreSetup =>
  createStoreSetup({ ...depsOf(files, processes), reader: createStoreFake({}), pid: PID, self: ['ask-marcel'] });

type Given = { readonly kept?: SyncWindow; readonly asked?: SyncWindow; readonly keeps?: SyncWindow };
const setUpEnded = async (run: Run, { kept, asked = { since: OLDER }, keeps }: Given = {}): Promise<{ readonly files: FilesFake; readonly lastLine: string | undefined }> => {
  const files = disk(kept);
  const summary = await setUpOn(files, programs(files, run, keeps)).wait(asked, SOURCES);
  return { files, lastLine: summary.ok ? summary.value.lastLine : undefined };
};
const idleEnd = ended(0, 'done');
const idle = (files: FilesFake): Processes => programs(files, idleEnd);

const NOT_STARTED: Run = err({ kind: 'not-started', message: 'cannot start' });
const NO_SIGN_IN = ended(1, 'failed at listFolders: Run `ask-marcel-office-auth login` to sign in.');

describe('a set-up for older days', () => {
  it.each([
    ['another copy kept it out', HELD],
    ['the program did not start', NOT_STARTED],
  ])('that did not begin, because %s, waits in check until the owner answered', async (_why, run) => {
    const { files } = await setUpEnded(run);
    const waiting = { since: OLDER, startedAt: NOW, sources: SOURCES };

    expect(await offered(files, idle(files))).toEqual(waiting);
    // No run brings the days by itself, and a run that nobody saw takes the offer not away.
    await createCollect(depsOf(files, idle(files)))([]);
    expect(await offered(files, idle(files))).toEqual(waiting);
    // The skill deletes the file after the answer.
    await files.remove(OFFER);
    expect(await offered(files, idle(files))).toBeUndefined();
  });

  // The usual refusal: the program itself sees the lock of the other sync and starts nothing.
  it.each(['wait', 'background'] as const)('that the program refuses at its start (%s) waits in check too, after the other sync', async (way) => {
    const files = disk();
    await files.writeText(LOCK, JSON.stringify({ pid: OTHER, started: NOW, command: 'sync' }));
    const busy = programs(files, idleEnd, undefined, [OTHER]);

    expect(await setUpOn(files, busy)[way]({ since: KEPT }, SOURCES)).toMatchObject({ ok: false, error: { cause: 'sync-running' } });
    expect(await offered(files, idle(files))).toBeUndefined();

    expect(await setUpOn(files, busy)[way]({ since: OLDER }, SOURCES)).toMatchObject({ ok: false, error: { cause: 'sync-running' } });
    expect(await offered(files, busy)).toBeUndefined();
    expect(await offered(files, idle(files))).toEqual({ since: OLDER, startedAt: NOW, sources: SOURCES });
  });

  it.each([
    ['ended well', ended(0, 'done')],
    ['found no sign-in', NO_SIGN_IN],
  ])('that began and %s is not lost: each later update has its first day', async (_how, run) => {
    const { files } = await setUpEnded(run, { keeps: { since: OLDER } });

    expect(await offered(files, idle(files))).toBeUndefined();
  });

  it('in the background is no offer while it runs, and one after a crash', async () => {
    const files = disk();
    await setUpOn(files, { ...programs(files, HELD), start: () => ok(PID) }).background({ since: OLDER }, SOURCES);

    expect(await offered(files, programs(files, HELD, undefined, [PID]))).toBeUndefined();
    expect(await offered(files, idle(files))).toMatchObject({ since: OLDER });
  });

  it('is still offered after a later set-up for other sources, and no more after one that brought its days', async () => {
    const { files } = await setUpEnded(HELD);
    await setUpOn(files, idle(files)).wait({ since: KEPT }, ['--notebooks', 'all']);

    expect(await offered(files, idle(files))).toMatchObject({ since: OLDER, sources: SOURCES });

    await setUpOn(files, programs(files, ended(0, 'done'), { since: OLDER })).wait({ since: OLDER }, SOURCES);

    expect(await offered(files, idle(files))).toBeUndefined();
    // The next set-up clears the file, so that it cannot come back when the store starts later one day.
    expect(files.removed).toEqual([]);
    await setUpOn(files, idle(files)).wait({ since: OLDER }, SOURCES);
    expect(files.removed).toEqual([OFFER]);
  });

  it('in a store that has nothing yet is no offer: the whole set-up comes again', async () => {
    const files = { ...disk(), listEntries: async () => ok([]) };
    await setUpOn(files, programs(files, HELD)).wait({ since: OLDER }, SOURCES);

    expect(files.written[OFFER]).toBeUndefined();
  });

  it('a file that the program cannot read is no offer', async () => {
    const files = disk();
    const texts = ['{', '{"since":"2026-10-31"}', `{"startedAt":"${NOW}","sources":[]}`, `{"since":"${OLDER}","startedAt":"soon","sources":[]}`];
    const offers = [];
    for (const text of texts) {
      await files.writeText(OFFER, text);
      offers.push(await offered(files, idle(files)));
    }

    expect(offers).toEqual([undefined, undefined, undefined, undefined]);
  });
});

describe('a set-up that another copy kept out', () => {
  const AGAIN = 'another copy of Microsoft 365 runs now. When it ended, run store-setup again.';
  const BY_ITSELF = 'another copy of Microsoft 365 runs now. Ask Marcel tries again by itself.';

  it.each<[string, SyncWindow, SyncWindow]>([
    ['one day before the first day of the store', { since: KEPT }, { since: '2026-11-26' }],
    ['more days than the store keeps', { sinceDays: 3 }, { sinceDays: 4 }],
    ['everything', { since: KEPT }, { since: 'all' }],
  ])('must start again for %s', async (_days, kept, asked) => {
    const { files, lastLine } = await setUpEnded(HELD, { kept, asked });

    expect(lastLine).toBe(AGAIN);
    expect(await offered(files, idle(files))).toMatchObject({ ...asked, sources: SOURCES });
  });

  it.each<[string, SyncWindow, SyncWindow]>([
    ['the first day of the store', { since: KEPT }, { since: KEPT }],
    ['the same day as a count', { since: KEPT }, { sinceDays: 3 }],
    ['fewer days', { since: OLDER }, { sinceDays: 3 }],
    ['a store that has everything', { since: 'all' }, { since: 'all' }],
  ])('has nothing to do again for %s', async (_days, kept, asked) => {
    const { files, lastLine } = await setUpEnded(HELD, { kept, asked });

    expect(lastLine).toBe(BY_ITSELF);
    expect(await offered(files, idle(files))).toBeUndefined();
  });

  it('after its first run of the sync tool has the older days, and the next run brings the source that is left', async () => {
    const files = disk();
    const rest = programs(files, HELD);
    const first = programs(files, idleEnd, { since: OLDER });
    const taken: Processes = { ...rest, run: async (command, options) => (command.includes('South') ? rest : first).run(command, options) };
    const summary = await setUpOn(files, taken).wait({ since: OLDER }, ['--team', 'North', '--team', 'South']);

    expect(summary).toMatchObject({ ok: true, value: { ok: false, lastLine: BY_ITSELF, notCopied: [{ source: 'South' }] } });
    expect(await offered(files, idle(files))).toBeUndefined();
  });

  it('a count of days is compared on the day of the set-up, not on a later day', async () => {
    const { files } = await setUpEnded(ended(1, 'busy'), { kept: { sinceDays: 3 }, asked: { since: OLDER }, keeps: { sinceDays: 30 } });

    expect(await offered(files, idle(files), '2026-12-09T08:00:00.000Z')).toBeUndefined();
  });
});

const page = readFileSync(path.join(import.meta.dir, '..', '..', '..', '..', 'skills', 'ask-marcel', 'references', 'store-setup.md'), 'utf8').replaceAll('\r\n', '\n');
const lineOf = (start: string): string => page.split('\n').find((line) => line.startsWith(start)) ?? '';

describe('the skill text on such a set-up', () => {
  // A set-up that is refused writes the file again. A file deleted after that start would take the only trace away.
  it('offers it until the owner answered, and deletes the file before it starts the set-up', () => {
    const offer = lineOf('`setUpAgain`:');

    expect(offer).toContain('no run does it by itself');
    expect(offer).toContain('In phase 1, write only the offer and this file name in `questions.md`.');
    expect(offer).toContain('After his answer, first delete `.marcel/set-up-again.json`, then start it on a yes.');
  });

  it('gives it each source of the store, but not the people of an older copy', () => {
    expect(lineOf('The run does not offer more history.')).toContain('with the flags of each source of the store but never `--people`, and `--background`');
  });
});
