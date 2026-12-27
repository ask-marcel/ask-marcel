import { describe, expect, it } from 'bun:test';
import { err, ok } from '../domain/result.ts';
import type { StoreSync } from '../domain/store-sync.ts';
import { createClockFake } from '../test-helpers/clock-fake.ts';
import type { FilesFake } from '../test-helpers/files-fake.ts';
import type { Seed } from '../test-helpers/first-copy-world.ts';
import { ASKED, FIRST, HOME, INDEX, MARKER, STORE, UPDATE, chosenText, collectOn, deps as depsOf, diskOf, first, setupOf } from '../test-helpers/first-copy-world.ts';
import { createLoggerFake } from '../test-helpers/logger-fake.ts';
import { createProcessesFake } from '../test-helpers/processes-fake.ts';
import { createStoreFake } from '../test-helpers/store-fake.ts';
import type { ChangesDeps } from './changes.ts';
import { createChanges } from './changes.ts';
import { createDone } from './done.ts';
import { createPlan } from './plan.ts';
import { createStoreSetup } from './store-setup.ts';

const [COLLECT, TEXT, WORKSPACE] = [`${HOME}/collect.json`, `${HOME}/text.json`, 'work'];
const SNAPSHOT = 'state/messages-2026-11-30T06-00-00Z.jsonl';
const HOUR = (hour: number): string => `2026-11-30T${String(hour).padStart(2, '0')}:00:00.123Z`;

const EVERY = ['--mailbox', '--onedrive', '--sites', 'all', '--lists', 'all', '--notebooks', 'all', '--plans', 'all'];
const FOLDERS = ['Mailbox', 'OneDrive', 'SharePoint sites', 'SharePoint lists', 'OneNote', 'Planner', 'Teams', 'Group inboxes', 'Loop workspaces', 'Chats', 'To Do', 'Calendar'];
const older = (sources: ReadonlyArray<string>, more: Partial<StoreSync> = {}): Seed => ({
  sync: { ...first, window: { since: '2026-11-26' }, sources, ...more },
  folders: FOLDERS,
  texts: { [TEXT]: '{}', [INDEX]: '', [`${HOME}/state.json`]: JSON.stringify({ cursor: HOUR(6), snapshot: SNAPSHOT }) },
});

const SETTINGS = `${STORE}/.sync-settings.json`;
// A set-up after another one.
const LATER = { earlier: { firstDay: '2026-11-26', sources: ['Mailbox'] } };
const DONE = { endedAt: '2026-11-29T08:20:00.000Z', ok: true, exitCode: 0, lastLine: 'done' };
const SET_UP = ['/tools/ask-marcel', 'store-setup', '--workspace', '/my work'];
const FROM_ANYWHERE = { setUpCommand: { words: SET_UP, shell: 'sh' } } as const;
type Asked = { readonly nothingNew: boolean; readonly digest: string; readonly lines: ReadonlyArray<string> };

const placesAt = (files: FilesFake, hour: number): Pick<ChangesDeps, 'files' | 'logger' | 'clock' | 'home' | 'workspace'> => ({
  files,
  logger: createLoggerFake(),
  clock: createClockFake(HOUR(hour), 0),
  home: HOME,
  workspace: WORKSPACE,
});

const planLinesAt = async (files: FilesFake, hour: number, command: Pick<ChangesDeps, 'setUpCommand'> = FROM_ANYWHERE): Promise<ReadonlyArray<string>> => {
  const reader = createStoreFake({ indexes: {} });
  const plan = await createPlan({ ...placesAt(files, hour), ...command, reader, store: STORE, version: '0.1.0', computerZone: 'UTC' })(COLLECT, TEXT);
  if (!plan.ok) throw new Error(plan.error.message);
  return (files.written[plan.value.file] ?? '').split('\n').filter((line) => line.startsWith('- **Can be missing'));
};

// The change gate and the plan of a run whose collect started at `hour`.
const runAt = async (files: FilesFake, hour: number, command: Pick<ChangesDeps, 'setUpCommand'> = FROM_ANYWHERE): Promise<Asked> => {
  await files.writeText(COLLECT, JSON.stringify({ ok: true, startedAt: HOUR(hour), endedAt: HOUR(hour), sources: [], agentPlugins: [] }));
  const state = await files.readText(`${HOME}/state.json`);
  const { snapshot } = JSON.parse(state.ok ? state.value : '{}') as { readonly snapshot: string };
  const store = createStoreFake({ indexes: { [INDEX]: [], [`${HOME}/${snapshot}`]: [] }, files: [] });
  const changes = await createChanges({ ...placesAt(files, hour), ...command, store, storeFolder: STORE, plugins: [], accounted: [], marker: MARKER })(COLLECT);
  if (!changes.ok) throw new Error(changes.error.message);
  const digest = files.written[changes.value.digestFile] ?? '';
  return { nothingNew: changes.value.nothingNew, digest, lines: await planLinesAt(files, hour, command) };
};
const isAsked = ({ nothingNew, digest, lines }: Asked): ReadonlyArray<unknown> => [nothingNew, digest.includes('## Ask the owner: places'), lines.length];
const [ASKS, SILENT] = [
  [false, true, 1],
  [true, false, 0],
];
const closeAt = async (files: FilesFake, hour: number): Promise<void> => {
  const { logger } = placesAt(files, hour);
  const done = await createDone({ files, logger, home: HOME, workspace: WORKSPACE, storeFolder: STORE, plugins: [], agentPlugins: [] })(COLLECT);
  expect(done).toMatchObject({ ok: true });
};
const collected = async (seed: Seed): Promise<FilesFake> => {
  const files = diskOf(seed);
  await collectOn(files);
  return files;
};

const WHY = 'An older version made this copy. When Microsoft refused something at that time, it could leave out places, and nobody was told.';
const EFFECT =
  'It takes every place of these kinds: also a whole place that you deleted from the copy, a new one, and one that you did not choose. A part that you deleted inside a place, for example one channel of a team, does not come back.';
const NAMES = 'SharePoint sites, SharePoint lists, OneNote notebooks, Planner plans';
const COMMAND = "`/tools/ask-marcel store-setup --workspace '/my work' --since 2026-11-26 --sites all --lists all --notebooks all --plans all --background` in a terminal";

describe('the lists that an older sync tool took as whole', () => {
  it('nothing is read again by itself, and the plan and the digest say why, what comes back and the command', async () => {
    const files = diskOf(older(EVERY));
    expect(await collectOn(files)).toEqual([UPDATE]);

    const { digest, lines } = await runAt(files, 7);

    expect(lines).toEqual([
      `- **Can be missing in your copy: some ${NAMES}.** ${WHY} To read the lists again and copy what is missing, say yes, or run ${COMMAND}. ${EFFECT} Without your yes, nothing is copied.`,
    ]);
    expect(digest).toContain(
      `\n\n## Ask the owner: places that an older version can have left out\n\n- Can be missing in the copy: some ${NAMES}. ${WHY}\n- The command that reads the lists again and copies what is missing: ${COMMAND}\n- ${EFFECT}\n\nTell the owner this in plain words, then ask one choice question: "Read these lists again?"`
    );
    expect(digest).toContain('Do not stop this run as one with nothing new: make the plan.');
  });

  it('it is asked until a run that asked is closed, and then never again', async () => {
    const files = await collected(older(EVERY));

    expect(isAsked(await runAt(files, 7))).toEqual(ASKS);
    // This run was stopped: nobody closed it.
    expect(isAsked(await runAt(files, 8))).toEqual(ASKS);
    await closeAt(files, 8);
    expect(await collectOn(files)).toEqual([UPDATE]);
    expect(isAsked(await runAt(files, 9))).toEqual(SILENT);
  });

  it('it is asked again after a scheduled run that the owner did not continue', async () => {
    const files = await collected(older(EVERY));
    await runAt(files, 7);
    await closeAt(files, 7);
    await files.writeText(`${HOME}/pending-run.json`, JSON.stringify({ run: `${HOME}/runs/2026-11-30T07-00-00Z` }));

    expect(isAsked(await runAt(files, 8))).toEqual(ASKS);
    await closeAt(files, 8);
    expect(isAsked(await runAt(files, 9))).toEqual(SILENT);
  });

  it.each<[string, ReadonlyArray<string>, string]>([
    ['--sites', ['--sites', 'all'], 'SharePoint sites'],
    ['--lists', ['--lists', 'all'], 'SharePoint lists'],
    ['--notebooks', ['--notebooks', 'all'], 'OneNote notebooks'],
    ['--plans', ['--plans', 'all'], 'Planner plans'],
    ['--loop', ['--loop', 'all'], 'Loop workspaces'],
  ])('of a set-up with %s alone, it names only that kind', async (_flag, sources, name) => {
    const { lines } = await runAt(await collected(older(['--mailbox', ...sources])), 7);

    expect(lines[0]).toStartWith(`- **Can be missing in your copy: some ${name}.** `);
    expect(lines[0]).toContain(` --since 2026-11-26 ${sources.join(' ')} --background\``);
  });

  it.each<[string, Seed]>([
    ['whose set-up asked for none of these', older(['--mailbox', '--teams', 'all', '--groups', 'all', '--onedrive'], { end: DONE })],
    ['whose set-up stopped, with all chats and To Do lists', older(FIRST)],
    ['whose set-up asked for one of each kind', older(['--site-url', 'https://tenant.example/sites/Offers', '--lists', 'Offers', '--notebook', 'Notes', '--plan', 'Offsite'])],
    ['whose one set-up was of the sync tool 0.4.0', { ...older(EVERY), chosen: chosenText({}) }],
    // It is asked for by itself, and then its list is read new.
    ['whose sites are missing as a whole', { ...older(['--mailbox', '--sites', 'all']), folders: ['Mailbox'] }],
    ['that the skill did not make', { ...older(EVERY), sync: undefined }],
  ])('a store %s gets no question', async (_which, seed) => {
    const files = await collected(seed);

    expect(isAsked(await runAt(files, 7))).toEqual(SILENT);
  });

  it.each<[string, Seed, string]>([
    ['a set-up that stopped names the teams and group inboxes after the refused one', older(['--teams', 'all', '--groups', 'all']), 'Teams, group inboxes'],
    ['a set-up that a crash stopped too', older(['--teams', 'all'], { end: null }), 'Teams'],
    // The record of the set-up with every site is gone: the last one wrote over it.
    [
      'a kind of a set-up before the last one is named',
      older(['--notebooks', 'all'], { end: DONE, earlier: { firstDay: '2026-11-26', sources: ['Mailbox', 'SharePoint sites/Offers', 'Teams/Sales'] } }),
      'SharePoint sites, OneNote notebooks, Teams',
    ],
    [
      'teams that the last set-up took whole are not',
      older(['--teams', 'all'], { end: DONE, earlier: { firstDay: '2026-11-26', sources: ['Teams/Sales', 'Planner/Move'] } }),
      'Planner plans',
    ],
    [
      'the list of 0.4.0 in a copy with an older set-up changes nothing',
      { ...older(['--sites', 'all'], { earlier: { firstDay: '2026-11-26', sources: ['Mailbox'] } }), chosen: chosenText({}) },
      'SharePoint sites',
    ],
    [
      'a copy that an older version of the skill keeps waiting',
      { ...older(['--sites', 'all']), texts: { ...older([]).texts, [ASKED]: `${JSON.stringify({ waiting: [], settled: first.startedAt })}\n` } },
      'SharePoint sites',
    ],
  ])('%s', async (_which, seed, names) => {
    const { lines } = await runAt(await collected(seed), 7);

    expect(lines[0]).toStartWith(`- **Can be missing in your copy: some ${names}.** `);
  });

  it('sites that come only now are not of an older version', async () => {
    const files = await collected({ ...older(['--mailbox', '--sites', 'all']), folders: ['Mailbox'] });
    const later = diskOf({ ...older(['--mailbox', '--sites', 'all']), texts: { ...older([]).texts, ...files.written }, chosen: chosenText({}) });

    await collectOn(later);

    expect(isAsked(await runAt(later, 7))).toEqual(SILENT);
  });

  it('a copy that this version made of one source gets no question after a set-up with every site', async () => {
    const files = diskOf({ texts: older([]).texts ?? {}, folders: ['Mailbox'], chosen: chosenText({}) });
    await setupOf(files).wait({ since: '2026-11-26' }, ['--mailbox']);
    await setupOf(files).wait({ since: '2026-11-26' }, ['--sites', 'all']);
    const later = diskOf({ texts: { ...older([]).texts, ...files.written }, folders: ['Mailbox', 'SharePoint sites'], chosen: chosenText({}) });

    await collectOn(later);

    expect(isAsked(await runAt(later, 7))).toEqual(SILENT);
  });

  it('it waits as long as the sync tool in use is an older one, and is not lost', async () => {
    const files = await collected(older(EVERY));
    expect(isAsked(await runAt(files, 7, { setUpCommand: null }))).toEqual(SILENT);
    await closeAt(files, 7);
    // The older tool read the sites again, and keeps no list of what is missing.
    await setupOf(files).wait({ since: '2026-11-26' }, ['--sites', 'all']);

    const { lines } = await runAt(files, 8);

    expect(lines[0]).toStartWith(`- **Can be missing in your copy: some ${NAMES}.** `);
  });

  it('a copy that this version set up from the start gets no question, also when a crash stopped its first set-up', async () => {
    const files = diskOf({ texts: older(EVERY).texts ?? {}, folders: FOLDERS });
    await setupOf(files).background({ since: '2026-11-26' }, EVERY);
    const record = await files.readText(MARKER);
    // No end, and the process is gone.
    expect(record.ok && JSON.parse(record.value).end).toBeNull();

    await collectOn(files);

    expect(isAsked(await runAt(files, 7))).toEqual(SILENT);
  });

  it('the command keeps the count of days of a store that has one', async () => {
    const files = await collected(older(['--sites', 'all']));
    await files.writeText(SETTINGS, JSON.stringify({ sinceDays: 30 }));

    const { lines } = await runAt(files, 7);

    expect(lines[0]).toContain("store-setup --workspace '/my work' --since-days 30 --sites all --background`");
  });

  it('a kind that a set-up read again since then is asked for no more', async () => {
    const files = await collected({ ...older(EVERY, LATER), chosen: chosenText({}) });

    await setupOf(files).wait({ since: '2026-11-26' }, ['--sites', 'all', '--lists', 'all', '--plans', 'all']);

    const { lines } = await runAt(files, 7);
    expect(lines[0]).toStartWith('- **Can be missing in your copy: some OneNote notebooks.** ');
    await setupOf(files).wait({ since: '2026-11-26' }, ['--notebooks', 'all']);
    expect(isAsked(await runAt(files, 8))).toEqual(SILENT);
  });

  it('a plan that is written after the yes of the owner does not ask again', async () => {
    const files = await collected({ ...older(['--sites', 'all'], LATER), chosen: chosenText({}) });
    expect(isAsked(await runAt(files, 7))).toEqual(ASKS);

    await setupOf(files).wait({ since: '2026-11-26' }, ['--sites', 'all']);

    expect(await planLinesAt(files, 7)).toStrictEqual([]);
  });

  it('nothing asks again while the set-up of the yes runs, and after a crash the next collect goes on with it', async () => {
    const files = await collected({ ...older(['--sites', 'all', '--plans', 'all'], LATER), chosen: chosenText({}) });
    await runAt(files, 7);

    await setupOf(files).background({ since: '2026-11-26' }, ['--sites', 'all']);

    const plans = '- **Can be missing in your copy: some Planner plans.** ';
    const inPlan = await planLinesAt(files, 7);
    expect([inPlan.length, inPlan[0]?.startsWith(plans)]).toEqual([1, true]);
    const next = await runAt(files, 8);
    expect(next.lines[0]).toStartWith(plans);
    // The process is gone, with no end in the record.
    expect(await collectOn(files)).toEqual([UPDATE, `ask-marcel-office-sync --out ${STORE} --keep-runs 30 --yes --sites all`]);
    const last = await runAt(files, 9);
    expect(last.lines[0]).toStartWith(plans);
  });

  it('a yes for every kind that runs now leaves no question', async () => {
    const files = await collected({ ...older(['--sites', 'all'], LATER), chosen: chosenText({}) });
    await runAt(files, 7);

    await setupOf(files).background({ since: '2026-11-26' }, ['--sites', 'all']);

    expect(await planLinesAt(files, 7)).toStrictEqual([]);
    expect(isAsked(await runAt(files, 8))).toEqual(SILENT);
  });

  it('the question comes back when the set-up of the yes stopped, also after the run that asked is closed', async () => {
    const files = await collected({ ...older(['--sites', 'all'], LATER), chosen: chosenText({}) });
    await runAt(files, 7);
    const command = `ask-marcel-office-sync --out ${STORE} --keep-runs 30 --since 2026-11-26 --yes --sites all`;
    const again = setupOf(files, { [command]: ok({ exitCode: 1, output: 'the disk is full' }) });
    const started = await again.background({ since: '2026-11-26' }, ['--sites', 'all']);
    await closeAt(files, 7);

    await again.child({ since: '2026-11-26' }, ['--sites', 'all'], started.ok ? started.value.startedAt : '');

    expect(isAsked(await runAt(files, 8))).toEqual(ASKS);
  });

  it('the question comes back when a crash stopped the set-up of the yes, and the next collect stops too', async () => {
    const files = await collected({ ...older(['--sites', 'all'], LATER), chosen: chosenText({}) });
    await runAt(files, 7);
    await setupOf(files).background({ since: '2026-11-26' }, ['--sites', 'all']);
    await closeAt(files, 7);

    await collectOn(files, { [`ask-marcel-office-sync --out ${STORE} --keep-runs 30 --yes --sites all`]: ok({ exitCode: 1, output: 'the disk is full' }) });

    expect(isAsked(await runAt(files, 8))).toEqual(ASKS);
  });

  it('a no stays a no when the set-up of another kind stopped, and an unheard question keeps every kind', async () => {
    const command = `ask-marcel-office-sync --out ${STORE} --keep-runs 30 --since 2026-11-26 --yes --sites all`;
    const afterStop = async (pending: string): Promise<ReadonlyArray<string>> => {
      const files = await collected({ ...older(['--sites', 'all', '--plans', 'all'], LATER), chosen: chosenText({}) });
      await runAt(files, 7);
      await closeAt(files, 7);
      await files.writeText(`${HOME}/pending-run.json`, pending);
      await setupOf(files, { [command]: ok({ exitCode: 1, output: 'the disk is full' }) }).wait({ since: '2026-11-26' }, ['--sites', 'all']);
      const { lines } = await runAt(files, 8);
      return lines.map((line) => line.split('**', 2)[1] ?? '');
    };

    expect(await afterStop('')).toEqual(['Can be missing in your copy: some SharePoint sites.']);
    expect(await afterStop(JSON.stringify({ run: `${HOME}/runs/2026-11-30T07-00-00Z` }))).toEqual(['Can be missing in your copy: some SharePoint sites, Planner plans.']);
  });

  it('a kind comes back when the run that asked was stopped: perhaps the owner never heard of it', async () => {
    const files = await collected({ ...older(['--sites', 'all', '--plans', 'all'], LATER), chosen: chosenText({}) });
    await runAt(files, 7);
    const command = `ask-marcel-office-sync --out ${STORE} --keep-runs 30 --since 2026-11-26 --yes --sites all`;
    await setupOf(files, { [command]: ok({ exitCode: 1, output: 'the disk is full' }) }).wait({ since: '2026-11-26' }, ['--sites', 'all']);

    const { lines } = await runAt(files, 8);

    expect(lines[0]).toStartWith('- **Can be missing in your copy: some SharePoint sites, Planner plans.** ');
  });

  it('a set-up of the owner that stopped before the first question takes no kind out of it', async () => {
    const files = await collected({ ...older(['--sites', 'all', '--plans', 'all'], LATER), chosen: chosenText({}) });
    const command = `ask-marcel-office-sync --out ${STORE} --keep-runs 30 --since 2026-11-26 --yes --sites all`;
    await setupOf(files, { [command]: ok({ exitCode: 1, output: 'the disk is full' }) }).wait({ since: '2026-11-26' }, ['--sites', 'all']);

    const { lines } = await runAt(files, 7);

    expect(lines[0]).toStartWith('- **Can be missing in your copy: some SharePoint sites, Planner plans.** ');
  });

  it('the yes is not lost when the program of the background does not start', async () => {
    const files = await collected({ ...older(['--sites', 'all'], LATER), chosen: chosenText({}) });
    await runAt(files, 7);
    const processes = createProcessesFake({}, { startWith: err({ kind: 'not-started', message: 'cannot start' }) });
    const setup = createStoreSetup({ ...depsOf(files, processes), reader: createStoreFake({}), pid: 100, self: ['ask-marcel'] });

    expect(await setup.background({ since: '2026-11-26' }, ['--sites', 'all'])).toMatchObject({ ok: false });
    // The plan of this run still has the command.
    expect(await planLinesAt(files, 7)).toHaveLength(1);
    await closeAt(files, 7);

    expect(await collectOn(files)).toEqual([UPDATE, `ask-marcel-office-sync --out ${STORE} --keep-runs 30 --yes --sites all`]);
    expect(await collectOn(files)).toEqual([UPDATE]);
    const { lines } = await runAt(files, 8);
    expect(lines).toStrictEqual([]);
  });

  it('a plan has no line when the sync tool in use is an older one since the digest', async () => {
    const files = await collected(older(EVERY));
    expect(isAsked(await runAt(files, 7))).toEqual(ASKS);

    expect(await planLinesAt(files, 7, { setUpCommand: null })).toStrictEqual([]);
  });

  it('a set-up for another source before the first collect does not lose it, and a set-up that stopped neither', async () => {
    const files = diskOf({ ...older(EVERY, LATER), chosen: chosenText({}) });
    const stopped = { [`ask-marcel-office-sync --out ${STORE} --keep-runs 30 --since 2026-11-26 --yes --sites all`]: ok({ exitCode: 1, output: 'not signed in' }) };

    await setupOf(files).wait({ since: '2026-11-26' }, ['--teams', 'all']);
    await setupOf(files, stopped).wait({ since: '2026-11-26' }, ['--sites', 'all']);

    const { lines } = await runAt(files, 7);
    expect(lines[0]).toStartWith(`- **Can be missing in your copy: some ${NAMES}.** `);
  });

  it('the yes of the owner is not lost when the sync tool stopped before it wrote its list', async () => {
    const files = await collected(older(EVERY));
    const flags = `ask-marcel-office-sync --out ${STORE} --keep-runs 30`;
    const stopped = { [`${flags} --since 2026-11-26 --yes --sites all`]: ok({ exitCode: 1, output: 'not signed in' }) };

    await setupOf(files, stopped).wait({ since: '2026-11-26' }, ['--sites', 'all']);

    expect(await collectOn(files)).toEqual([UPDATE, `${flags} --yes --sites all`]);
    expect(await collectOn(files)).toEqual([UPDATE]);
  });

  it.each<[string, ReadonlyArray<unknown>]>([
    ['{ "kinds": ["--fax", 7, "--sites"] }', ASKS],
    ['{ "kinds": "--sites" }', SILENT],
    ['damaged', SILENT],
  ])('a file of the question with %s in it asks only for kinds that there are', async (text, expected) => {
    const files = await collected(older(EVERY));
    await files.writeText(`${HOME}/old-lists.json`, text);

    const asked = await runAt(files, 7);

    expect(isAsked(asked)).toEqual(expected);
    expect(asked.lines.every((line) => line.startsWith('- **Can be missing in your copy: some SharePoint sites.** '))).toBe(true);
  });

  it('the first day comes from the settings of the store, and not from a set-up that the store refused', async () => {
    const wish = older(EVERY, { window: { since: '2026-10-01' }, end: { ...DONE, ok: false, exitCode: 4 } });
    const kept = await collected({ ...wish, texts: { ...wish.texts, [SETTINGS]: '{ "since": "2026-11-26" }' } });
    const { lines } = await runAt(kept, 7);
    expect(lines[0]).toContain(COMMAND);

    const unknown = await collected(wish);
    expect(isAsked(await runAt(unknown, 7))).toEqual(SILENT);
  });

  it('the command keeps a window that moves, and the question waits while no first day is known', async () => {
    const moving = await runAt(await collected(older(EVERY, { window: { sinceDays: 30 } })), 7);
    expect(moving.lines[0]).toContain(" --workspace '/my work' --since-days 30 --sites all ");

    const files = await collected(older(EVERY));
    const record = await files.readText(MARKER);
    await files.writeText(MARKER, 'damaged');
    expect(isAsked(await runAt(files, 7))).toEqual(SILENT);
    await closeAt(files, 7);
    await files.writeText(MARKER, record.ok ? record.value : '');
    expect(isAsked(await runAt(files, 8))).toEqual(ASKS);
  });
});
