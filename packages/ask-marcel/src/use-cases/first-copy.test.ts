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
import type { StoreSetupSummary } from './store-setup.ts';
import { createStoreSetup } from './store-setup.ts';

const HOME = 'work/.marcel';
const STORE = `${HOME}/store`;
const MARKER = `${HOME}/store-sync.json`;
const INDEX = `${STORE}/Mailbox/_meta/messages.jsonl`;
const CHOSEN = `${STORE}/.chosen-sources.json`;
const ASKED = `${HOME}/first-copy.json`;
const NOW = '2026-11-30T08:00:00.000Z';
const FIRST = ['--mailbox', '--calendar', '--todo-lists', 'all', '--people', '--chats', 'all'];
const SET_UP = `ask-marcel-office-sync --out ${STORE} --keep-runs 30 --since-days 3 --yes ${FIRST.join(' ')}`;
const UPDATE = `ask-marcel-office-sync update --out ${STORE} --keep-runs 30`;
const AGAIN = 'Microsoft is busy. Ask Marcel tries again by itself.';
const NEXT = 'Ask Marcel did not come to it yet. It goes on by itself.';

const end = { endedAt: '2026-11-29T08:20:00.000Z', ok: false, exitCode: 1, lastLine: 'failed at listEvents: HTTP 429' };
const first: StoreSync = { pid: 55, startedAt: '2026-11-29T08:00:00.000Z', window: { sinceDays: 3 }, sources: FIRST, background: false, earlier: null, end };
const later: StoreSync = { ...first, sources: ['--notebooks', 'all'], earlier: { firstDay: '2026-11-26', sources: ['Mailbox'] } };

type Chosen = { readonly sources?: ReadonlyArray<unknown>; readonly asked?: ReadonlyArray<unknown> };
const chosenText = ({ sources = [], asked = [] }: Chosen): string => JSON.stringify({ version: 1, sources, asked });

type Seed = {
  readonly folders?: ReadonlyArray<string>;
  readonly chosen?: string;
  readonly sync?: StoreSync;
  readonly missing?: ReadonlyArray<string>;
  readonly texts?: Readonly<Record<string, string>>;
};

const diskOf = ({ folders = [], chosen, sync, missing = [], texts = {} }: Seed): FilesFake =>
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

const deps = (files: FilesFake, processes: ProcessesFake) =>
  ({ files, processes, logger: createLoggerFake(), clock: createClockFake(NOW, 0), store: STORE, workspace: 'work', marker: MARKER, home: HOME }) as const;

const TOOLS = ['ask-marcel-office-sync', 'ask-marcel-office-auth', 'ask-marcel-office-read', 'ask-marcel-office-write'];
const checked = async (files: FilesFake): Promise<Pick<Readiness, 'ready' | 'storeSetUp' | 'notCopied'> | undefined> => {
  const folders = { memoryFolder: `${HOME}/memory`, storeFolder: STORE, pluginsFolder: `${HOME}/plugins`, oldHome: 'work/.auto-chef' };
  const check = createCheckWorkspace({ ...deps(files, createProcessesFake()), ...folders, tools: createToolsFake(TOOLS) });
  const read = await check({ plugins: [], invalid: [], research: [], rules: [], noProof: [] });
  return read.ok ? { ready: read.value.ready, storeSetUp: read.value.storeSetUp, ...(read.value.notCopied !== undefined && { notCopied: read.value.notCopied }) } : undefined;
};

const setUp = async (files: FilesFake, exitCode: number, output: string): Promise<StoreSetupSummary | undefined> => {
  const processes = createProcessesFake({ [SET_UP]: ok({ exitCode, output }) });
  const summary = await createStoreSetup({ ...deps(files, processes), reader: createStoreFake({}), pid: 100, self: ['ask-marcel'] }).wait({ sinceDays: 3 }, FIRST);
  return summary.ok ? summary.value : undefined;
};

const collectOn = async (files: FilesFake, outcomes: Parameters<typeof createProcessesFake>[0] = {}): Promise<ReadonlyArray<string>> => {
  const processes = createProcessesFake(outcomes);
  await createCollect(deps(files, processes))([]);
  return processes.started.map(({ command }) => command.join(' '));
};

describe('the sources of the first copy that are not there yet', () => {
  it('store-setup names each one with its reason in plain words, from the list of the sync tool', async () => {
    const chosen = chosenText({
      sources: [
        { kind: 'mailbox', id: 'me', name: 'Mailbox', since: '2026-11-30', reason: 'failed at listFolders: HTTP 429' },
        { kind: 'people', id: 'me', name: 'People', since: '2026-11-30' },
        { kind: 'chats', id: 'chats', name: 'Chats', reason: 'failed at sync: not in the copy yet, and this run did not ask for it; the next update does' },
        {
          kind: 'team',
          id: 'team-1',
          name: 'Sales',
          parts: [
            { id: 'c-1', name: 'Deals', refused: ['2026-11-30'], reason: 'its posts could not be listed: Access denied (HTTP 403)' },
            { id: 'c-2', name: 'Old deals', refused: ['2026-11-28', '2026-11-29', '2026-11-30'], reason: 'its posts could not be listed: Access denied (HTTP 403)' },
          ],
        },
      ],
      asked: [
        { kind: 'todo', name: 'every To Do list', ask: { every: ['todo'] }, reason: 'failed at listTaskLists: HTTP 429' },
        { kind: 'plan', name: 'every plan', ask: { every: ['plan'] }, of: [{ id: 'g-1', name: 'North', reason: 'HTTP 503' }] },
      ],
    });

    const summary = await setUp(diskOf({ chosen }), 3, 'the first copy is not complete: Mailbox');

    expect(summary?.ok).toBe(true);
    expect(summary?.notCopied).toEqual([
      { source: 'Mailbox', reason: AGAIN },
      { source: 'People', reason: NEXT },
      { source: 'Chats', reason: NEXT },
      { source: 'Sales (Deals)', reason: 'Microsoft refused the access. Ask its owner to give you access.' },
      { source: 'every To Do list', reason: AGAIN },
      { source: 'every plan (North)', reason: AGAIN },
    ]);
  });

  it('a whole copy, a list that cannot be read and an entry with no name give nothing to name', async () => {
    const wanted = [
      chosenText({}),
      '{"version":1',
      '{"sources":"none"}',
      chosenText({ sources: [{ kind: 'mailbox' }, { name: 'Mailbox' }, null] }),
      '{"sources":[],"asked":7}',
      chosenText({ asked: [{ kind: 'plan', name: 'every plan', of: [] }] }),
    ];

    const found = await Promise.all(wanted.map(async (chosen) => setUp(diskOf({ chosen, folders: ['Mailbox', 'Calendar', 'To Do', 'People', 'Chats'] }), 0, 'done')));

    expect(found.map((one) => [one?.ok, one !== undefined && 'notCopied' in one])).toEqual(wanted.map(() => [true, false]));
  });

  it('a set-up that stopped names them too, and check goes on from there: no second set-up', async () => {
    const chosen = chosenText({ sources: [{ kind: 'mailbox', name: 'Mailbox', reason: 'failed at listFolders: HTTP 401' }] });
    const files = diskOf({ chosen });

    const summary = await setUp(files, 1, 'failed at listFolders: HTTP 401');

    expect([summary?.ok, summary?.notCopied]).toEqual([false, [{ source: 'Mailbox', reason: 'your sign-in to Microsoft ended. Sign in again.' }]]);
    expect(await checked(files)).toEqual({ ready: false, storeSetUp: true, notCopied: [{ source: 'Mailbox', reason: 'your sign-in to Microsoft ended. Sign in again.' }] });
    expect(await collectOn(files)).toEqual([UPDATE]);
  });

  it('check is ready when only the mail is there, and not while the mail is missing', async () => {
    const calendar = { kind: 'calendar', name: 'Calendar', reason: 'failed at listEvents: HTTP 429' };
    const mail = { kind: 'mailbox', name: 'Mailbox', reason: 'failed at listFolders: HTTP 403', refused: ['2026-11-28', '2026-11-29'] };

    const withMail = diskOf({ folders: ['Mailbox'], chosen: chosenText({ sources: [calendar] }) });
    expect(await checked(withMail)).toEqual({
      ready: true,
      storeSetUp: true,
      notCopied: [{ source: 'Calendar', reason: AGAIN }],
    });
    const waiting = diskOf({ folders: ['Calendar'], chosen: chosenText({ sources: [mail] }) });
    const noMail = await checked(waiting);
    expect([noMail?.ready, noMail?.notCopied?.length]).toEqual([false, 1]);
    // A mailbox that Microsoft refuses for good (no mail in this account) stops nothing.
    const none = { ...mail, refused: [...mail.refused, '2026-11-30'] };
    const refusedMail = diskOf({ folders: ['Calendar'], chosen: chosenText({ sources: [none] }) });
    expect(await checked(refusedMail)).toEqual({ ready: true, storeSetUp: true });
  });

  it('with no source and no list, the store is not set up', async () => {
    const files = diskOf({ chosen: chosenText({}) });

    expect(await checked(files)).toEqual({ ready: false, storeSetUp: false });
    expect(await collectOn(files)).toEqual([]);
  });
});

// Each source of a set-up: its flag, its folder, its kind and its words.
const EVERY = [
  ['--mailbox', 'Mailbox', 'mailbox', 'Mailbox'],
  ['--calendar', 'Calendar', 'calendar', 'Calendar'],
  ['--todo-lists all', 'To Do', 'todo', 'every To Do list'],
  ['--people', 'People', 'people', 'People'],
  ['--chats all', 'Chats', 'chats', 'Chats'],
  ['--teams all', 'Teams', 'team', 'every team'],
  ['--groups all', 'Group inboxes', 'group', 'every group inbox'],
  ['--onedrive', 'OneDrive', 'library', 'OneDrive'],
  ['--sites all', 'SharePoint sites', 'site', 'every SharePoint site'],
  ['--notebooks all', 'OneNote', 'notebook', 'every notebook'],
  ['--plans all', 'Planner', 'plan', 'every plan'],
] as const;
const REST = '--calendar --people --chats all';
const askOf = (flags: string): string => `ask-marcel-office-sync --out ${STORE} --keep-runs 30 --yes ${flags}`;

describe('a store whose first copy an older sync tool did not finish', () => {
  it('a store that got nothing at all is not set up: the set-up runs again, and check names no source', async () => {
    expect(await checked(diskOf({ sync: first }))).toEqual({ ready: false, storeSetUp: false });
  });

  it('collect asks one time for what the first set-up did not get, after the update', async () => {
    const files = diskOf({ sync: first, folders: ['Mailbox', 'To Do'], texts: { [`${HOME}/todo-lists.json`]: '{}' } });

    expect(await checked(files)).toEqual({ ready: true, storeSetUp: true, notCopied: ['Calendar', 'People', 'Chats'].map((source) => ({ source, reason: NEXT })) });
    expect(await collectOn(files, { [askOf(REST)]: ok({ exitCode: 3, output: '' }) })).toEqual([UPDATE, askOf(REST)]);
    expect(await collectOn(files)).toEqual([UPDATE]);
    // From now on, only the list of the sync tool counts.
    expect(await checked(files)).toEqual({ ready: true, storeSetUp: true });
  });

  it('after a later set-up replaced the record, the five sources of the first one still count, with those of the later one', async () => {
    const files = diskOf({ sync: later, folders: ['To Do', 'Mailbox'], missing: [INDEX], texts: { [`${HOME}/todo-lists.json`]: '{}' } });

    const read = await checked(files);

    expect([read?.ready, read?.notCopied?.map(({ source }) => source)]).toEqual([false, ['Mailbox', 'Calendar', 'People', 'Chats', 'every notebook']]);
    expect(await collectOn(files)).toEqual([UPDATE, askOf('--mailbox --calendar --people --chats all --notebooks all')]);
  });

  it('it asks again when the sync tool did not take the question, and not when its list has them now', async () => {
    const seed: Seed = { sync: { ...first, sources: ['--mailbox', '--people'] }, folders: ['Mailbox'] };
    const failing = { [askOf('--people')]: ok({ exitCode: 1, output: 'failed at listPeople: HTTP 429' }) };
    const files = diskOf(seed);

    expect(await collectOn(files, failing)).toEqual([UPDATE, askOf('--people')]);
    expect(files.written[ASKED]).toBeUndefined();
    expect(await collectOn(files, failing)).toEqual([UPDATE, askOf('--people')]);

    const kept = diskOf({ ...seed, chosen: chosenText({ sources: [{ kind: 'people', name: 'People', reason: 'HTTP 429' }] }) });
    const before = await checked(kept);
    expect(before?.notCopied).toEqual([{ source: 'People', reason: AGAIN }]);
    await collectOn(kept, failing);
    expect(kept.written[ASKED]).toBe('{"asked":true}\n');
    const read = await checked(kept);
    expect(read?.notCopied).toEqual([{ source: 'People', reason: AGAIN }]);
  });

  it('a later set-up that an older sync tool stopped is asked for again, also after a first one that is whole', async () => {
    const all = ['Mailbox', 'Calendar', 'To Do', 'People', 'Chats'];
    const teams = { ...later, sources: ['--teams', 'all', '--groups', 'all'] };
    const files = diskOf({ sync: teams, folders: [...all, 'Teams'], texts: { [INDEX]: '', [ASKED]: '{"asked":false}\n' } });

    const read = await checked(files);

    expect(read?.notCopied).toEqual([{ source: 'every group inbox', reason: NEXT }]);
    expect(await collectOn(files)).toEqual([UPDATE, askOf('--groups all')]);
    expect(files.written[ASKED]).toBe('{"asked":true}\n');
  });

  it('each source that a set-up can name is compared with its folder', async () => {
    const seed: Seed = { sync: { ...first, sources: EVERY.flatMap(([flag]) => flag.split(' ')) }, folders: ['Mailbox'], missing: [INDEX] };
    const empty = diskOf(seed);

    const read = await checked(empty);

    expect(read?.notCopied).toEqual(EVERY.map((one) => ({ source: one[3], reason: NEXT })));
    expect(await collectOn(empty)).toEqual([UPDATE, askOf(EVERY.map(([flag]) => flag).join(' '))]);
    const whole = await checked(diskOf({ ...seed, folders: EVERY.map(([, folder]) => folder), texts: { [INDEX]: '' }, missing: [] }));
    expect(whole).toEqual({ ready: true, storeSetUp: true });
  });

  it.each(EVERY)('%s in the list of the sync tool is not asked for a second time', async (_flag, _folder, kind, source) => {
    const chosen = chosenText({ sources: [{ kind, name: 'One', parts: [{ id: 'no-name' }] }] });

    const read = await checked(diskOf({ sync: { ...first, sources: EVERY.flatMap(([flag]) => flag.split(' ')) }, folders: ['Mailbox'], missing: [INDEX], chosen }));

    expect(read?.notCopied?.map((one) => one.source)).toEqual(['One', ...EVERY.map((one) => one[3]).filter((name) => name !== source)]);
  });

  it('a whole store, a store that the skill did not make and one whose update failed get no question', async () => {
    const whole = diskOf({ sync: { ...first, sources: ['--mailbox', '--sites', 'all'] }, folders: ['Mailbox', 'SharePoint sites'] });
    expect(await collectOn(whole)).toEqual([UPDATE]);
    expect(whole.written[ASKED]).toBe('{"asked":true}\n');

    const byHand = diskOf({ folders: ['Mailbox'] });
    expect(await collectOn(byHand)).toEqual([UPDATE]);
    expect(byHand.written[ASKED]).toBeUndefined();

    const failed = diskOf({ sync: { ...first, sources: ['--people'] }, folders: ['Mailbox'] });
    expect(await collectOn(failed, { [UPDATE]: ok({ exitCode: 1, output: 'not signed in' }) })).toEqual([UPDATE]);
  });

  it('a set-up with this version asks nothing again later, also when a source of it is empty', async () => {
    const files = diskOf({ folders: ['Mailbox'] });

    await setUp(files, 0, 'done');

    expect(await collectOn(files, {})).toEqual([UPDATE]);
    const stopped = diskOf({ folders: ['Mailbox'] });
    await setUp(stopped, 1, 'failed at listEvents: HTTP 429');
    expect(stopped.written[ASKED]).toBe('{"asked":false}\n');
    // A list that cannot be read says nothing.
    const damaged = diskOf({ folders: ['Mailbox'], chosen: '{"sources":"none"}' });
    await setUp(damaged, 1, 'failed at listEvents: HTTP 429');
    expect(damaged.written[ASKED]).toBe('{"asked":false}\n');
    // The sync tool has a list of another set-up, and it did not take the sources of this one: the store was held.
    const held = diskOf({ folders: ['Mailbox'], chosen: chosenText({}) });
    await setUp(held, 4, 'the store is held');
    expect(held.written[ASKED]).toBeUndefined();
  });
});
