import { describe, expect, it } from 'bun:test';
import { createClockFake } from '../test-helpers/clock-fake.ts';
import { createFilesFake } from '../test-helpers/files-fake.ts';
import type { FilesFake } from '../test-helpers/files-fake.ts';
import { createLoggerFake } from '../test-helpers/logger-fake.ts';
import { createStoreFake } from '../test-helpers/store-fake.ts';
import type { ChangesSummary } from './changes.ts';
import { createChanges } from './changes.ts';
import { createDone } from './done.ts';
import { createPlan } from './plan.ts';

// The first copy is not complete: each plan says what is missing, and never that a day is free when no calendar tells it.
const [WORKSPACE, HOME, STORE] = ['work', 'work/.marcel', 'work/.marcel/store'];
const [CHOSEN, COLLECT, TEXT] = [`${STORE}/.chosen-sources.json`, `${HOME}/collect.json`, `${HOME}/plan-text.json`];
const [TOLD, PENDING] = [`${HOME}/first-copy-told.json`, `${HOME}/pending-run.json`];
const SNAPSHOT = 'state/messages-2026-12-01T00-00-00Z.jsonl';
const DAYS = ['2026-11-28', '2026-11-29', '2026-11-30'];
const BUSY = 'failed at listEvents: HTTP 429';
const DENIED = 'failed at listEvents: Access denied (HTTP 403)';

const calendar = { kind: 'calendar', id: 'me', name: 'Calendar', reason: BUSY };
const tasks = { kind: 'todo', id: 'list-1', name: 'Home', reason: BUSY };
const refused = { ...calendar, reason: DENIED, refused: DAYS };

const refusedTasks = { ...tasks, refused: DAYS };
const FIRST_TEXTS = {
  [`${STORE}/Mailbox/_meta/messages.jsonl`]: '',
  [`${HOME}/state.json`]: JSON.stringify({ cursor: '2026-12-01T00:00:00.000Z', snapshot: SNAPSHOT }),
};

const diskOf = (sources: ReadonlyArray<unknown>, texts: Readonly<Record<string, string>> = {}): FilesFake =>
  createFilesFake({
    folders: { [WORKSPACE]: [] },
    texts: {
      [CHOSEN]: JSON.stringify({ version: 1, sources, asked: [] }),
      ...FIRST_TEXTS,
      ...texts,
    },
  });
const nowHas = async (files: FilesFake, sources: ReadonlyArray<unknown>): Promise<void> => {
  await files.writeText(CHOSEN, JSON.stringify({ version: 1, sources, asked: [] }));
};

type Ran = { readonly summary: ChangesSummary; readonly digest: string; readonly plan: string; readonly header: ReadonlyArray<string> };
type Until = 'changes' | 'plan' | 'done';

// One run that started at this hour of the day, up to a step.
const runAt = async (files: FilesFake, hour: string, until: Until = 'done', text: object = {}): Promise<Ran> => {
  const at = `2026-12-01T${hour}:00:00.000Z`;
  await files.writeText(COLLECT, JSON.stringify({ ok: true, startedAt: at, endedAt: `2026-12-01T${hour}:05:00.000Z`, sources: [], agentPlugins: [] }));
  await files.writeText(TEXT, JSON.stringify(text));
  const store = createStoreFake({ indexes: { [`${STORE}/Mailbox/_meta/messages.jsonl`]: [], [`${HOME}/${SNAPSHOT}`]: [] } });
  // Each snapshot of the closed runs is empty too.
  const reader = { ...store, readMessageIndex: async () => ({ ok: true as const, value: { messages: [], badLines: 0 } }) };
  const [clock, logger] = [createClockFake(`2026-12-01T${hour}:10:00.000Z`, 0), createLoggerFake()];
  const places = { workspace: WORKSPACE, home: HOME, storeFolder: STORE };
  const changes = await createChanges({ files, store: reader, clock, logger, ...places, marker: `${HOME}/store-sync.json`, plugins: [], accounted: [] })(COLLECT);
  if (!changes.ok) throw new Error(changes.error.message);
  const digest = files.written[changes.value.digestFile] ?? '';
  if (until === 'changes') return { summary: changes.value, digest, plan: '', header: [] };
  const made = await createPlan({ files, reader, clock, logger, workspace: WORKSPACE, home: HOME, store: STORE, version: '0.1.0', computerZone: 'UTC' })(COLLECT, TEXT);
  if (!made.ok) throw new Error(made.error.message);
  const plan = files.written[made.value.file] ?? '';
  if (until === 'done') await createDone({ files, logger, ...places, plugins: [], agentPlugins: [] })(COLLECT);
  return { summary: changes.value, digest, plan, header: plan.split('\n').filter((line) => line.startsWith('- **')) };
};

const WAITING = '- **Not in your copy yet: Calendar, Home.** Microsoft is busy. Ask Marcel tries again by itself.';
// Microsoft refuses the chats, the team Sales and one channel of the team North for good.
const CHATS = [
  { kind: 'chats', name: 'Chats', refused: DAYS },
  { kind: 'team', name: 'Sales', refused: DAYS },
  { kind: 'team', name: 'North', parts: [{ name: 'North', refused: DAYS }] },
];
const NO_ACCESS = '- **No access: Calendar.** Microsoft refuses it. Perhaps it is switched off for your account. Ask Marcel goes on without it.';

describe('what the owner hears of a first copy that is not complete', () => {
  it('each plan names the missing sources until they are there, one line for each reason', async () => {
    const files = diskOf([calendar, tasks]);

    const first = await runAt(files, '08');
    const second = await runAt(files, '10');

    expect([first.header, second.header]).toEqual([[WAITING], [WAITING]]);
    expect([first.summary.nothingNew, first.summary.notCopied]).toEqual([false, ['Calendar', 'Home']]);
    expect(first.digest).toBe(
      [
        '# Changes since 2026-12-01T00:00:00.000Z',
        '',
        '## Tell the owner: the first copy',
        '',
        '- Calendar is not in the copy yet. Reason: Microsoft is busy. Ask Marcel tries again by itself.',
        '- Home is not in the copy yet. Reason: Microsoft is busy. Ask Marcel tries again by itself.',
        '',
        'Do not stop this run as one with nothing new: make the plan.',
        '',
        "News: 0. Owner's changes: 0.",
        '',
        'Nothing new.',
        '',
      ].join('\n')
    );
    // The last plan said it: a run with nothing new can stop.
    expect(second.summary.nothingNew).toBe(true);
    expect(second.digest).not.toContain('make the plan');

    await nowHas(files, [{ ...tasks, reason: 'failed at listTasks: fetch failed' }]);
    const third = await runAt(files, '12');
    expect(third.header).toEqual(['- **Not in your copy yet: Home.** There was no network. Ask Marcel tries again by itself.']);
    expect([third.summary.nothingNew, third.digest.includes('- Calendar is in the copy now.')]).toEqual([false, true]);

    await nowHas(files, []);
    const last = await runAt(files, '14');
    expect([last.header, last.summary.nothingNew, 'notCopied' in last.summary]).toEqual([[], false, false]);
    const quiet = await runAt(files, '16');
    expect([quiet.summary.nothingNew, quiet.digest.includes('first copy')]).toEqual([true, false]);
  });

  it('with no calendar in the store, no day is called free', async () => {
    const files = diskOf([calendar]);
    const block = { rows: [{ start: '2026-12-01T09:00:00Z', end: null, type: 'Block', text: 'Write the offer' }] };

    const free = await runAt(files, '08');
    const busy = await runAt(files, '09', 'done', block);

    expect(free.plan).not.toContain('No meeting and no block today.');
    expect(free.plan).not.toContain('No other meeting this week.');
    expect(free.plan.split('Your calendar is not in the copy yet.')).toHaveLength(3);
    expect(busy.plan).toContain('Your calendar is not in the copy yet.\n\n| Time |');

    await nowHas(files, [tasks]);
    const known = await runAt(files, '10');
    expect(known.plan).toContain('No meeting and no block today.');
    expect(known.plan).toContain('No other meeting this week.');
  });

  it('a source that Microsoft refuses for good is named by one plan, and the day still says that no calendar tells it', async () => {
    const files = diskOf([refused]);

    const first = await runAt(files, '08');
    const second = await runAt(files, '10');

    expect([first.header, first.summary.nothingNew, 'notCopied' in first.summary]).toEqual([[NO_ACCESS], false, false]);
    expect(first.digest).toContain(
      '- Calendar: Microsoft refuses it for good. Perhaps it is switched off for your account. The plan says it one time, and the run goes on without it.'
    );
    expect(first.plan).toContain('Ask Marcel has no access to your calendar.');
    expect([second.header, second.summary.nothingNew]).toEqual([[], true]);
    expect(second.plan).toContain('Ask Marcel has no access to your calendar.');

    const third = await runAt(files, '11');
    expect([third.header, third.summary.nothingNew]).toEqual([[], true]);

    // It worked for a time, and is refused again: that is new.
    await nowHas(files, []);
    await runAt(files, '12');
    await nowHas(files, [refused]);
    const again = await runAt(files, '14');
    expect(again.header).toEqual([NO_ACCESS]);
  });

  it('a refused channel is not in this line: it is in the list of the chats and channels with no access', async () => {
    const files = diskOf(CHATS);

    const { header } = await runAt(files, '08', 'plan');
    await runAt(files, '09', 'plan');

    expect(header).toEqual(['- **No access: Chats, Sales.** Microsoft refuses it. Perhaps it is switched off for your account. Ask Marcel goes on without it.']);
    expect(JSON.parse(files.written[TOLD] ?? '').refused.map(({ name }: { readonly name: string }) => name)).toEqual(['Chats', 'Sales']);
  });

  it('a refused library, and the refused list of one group, are in this line: no other list has them', async () => {
    const files = diskOf([]);
    const library = { kind: 'site', name: 'Offers', parts: [{ name: 'Archive', refused: DAYS }] };
    const list = { kind: 'team', name: 'every team', of: [{ name: 'North', refused: DAYS }] };
    await files.writeText(CHOSEN, JSON.stringify({ version: 1, sources: [library], asked: [list] }));

    const { header } = await runAt(files, '08');

    expect(header).toEqual([NO_ACCESS.replace('Calendar', 'Offers (Archive), every team (North)')]);
  });

  it('the refused source is named again while no run that the owner saw named it', async () => {
    const files = diskOf([refused]);

    await runAt(files, '08', 'changes');
    const noPlan = await runAt(files, '09', 'plan');
    const notClosed = await runAt(files, '10');
    expect([noPlan.header, notClosed.header]).toEqual([[NO_ACCESS], [NO_ACCESS]]);

    // A scheduled run that the owner did not continue is not seen.
    await files.writeText(PENDING, JSON.stringify({ run: '2026-12-01T10-00-00Z' }));
    const unseen = await runAt(files, '11');
    expect(unseen.header).toEqual([NO_ACCESS]);
    await files.writeText(PENDING, '');
    const after = await runAt(files, '12');
    expect(after.header).toEqual([]);
  });

  it('each refused source is told by itself, and one that is not the calendar says nothing of the day', async () => {
    const [none, noChats] = [
      { kind: 'todo', name: 'Home', refused: DAYS },
      { kind: 'chats', name: 'Chats', refused: DAYS },
    ];
    const files = diskOf([none]);

    const first = await runAt(files, '08');
    expect(first.header).toEqual([NO_ACCESS.replace('Calendar', 'Home')]);
    expect(first.plan).toContain('No meeting and no block today.');
    await nowHas(files, [none, noChats]);
    const second = await runAt(files, '09');
    expect(second.header).toEqual([NO_ACCESS.replace('Calendar', 'Chats')]);
    await nowHas(files, [noChats]);
    await runAt(files, '10');

    expect(JSON.parse(files.written[TOLD] ?? '').refused.map(({ name }: { readonly name: string }) => name)).toEqual(['Chats']);
  });

  it('before the third day, a refused source of the owner has the words of a refusal that can end', async () => {
    const files = diskOf([
      { ...calendar, reason: DENIED, refused: DAYS.slice(0, 2) },
      { kind: 'group', name: 'North', reason: 'failed at listThreads: HTTP 403' },
    ]);

    const { header } = await runAt(files, '08');

    expect(header).toEqual([
      '- **Not in your copy yet: Calendar.** Microsoft refused the access. Perhaps it is switched off for your account. Ask Marcel tries again by itself.',
      '- **Not in your copy yet: North.** Microsoft refused the access. Ask its owner to give you access.',
    ]);
  });

  it('a long list is cut, and a name cannot change the form of the plan', async () => {
    const names = ['A*b', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven'];
    const sources = names.map((name) => ({ kind: 'plan', name, reason: 'HTTP 503' }));
    const files = diskOf(sources);

    const { header } = await runAt(files, '08');
    await nowHas(files, sources.slice(0, 5));
    const five = await runAt(files, '09');

    expect(five.header).toEqual([String.raw`- **Not in your copy yet: A\*b, Two, Three, Four, Five.** Microsoft is busy. Ask Marcel tries again by itself.`]);
    expect(header).toEqual([String.raw`- **Not in your copy yet: A\*b, Two, Three, Four, Five and 2 more.** Microsoft is busy. Ask Marcel tries again by itself.`]);
  });

  it('a told file that is damaged knows nothing: the plan says it again, and calls no source there', async () => {
    const files = diskOf([refused], { [TOLD]: '{"awaited":"x","refused":[null,{"name":7}]}' });
    const parts = [7, 'Calendar', { kind: 'calendar', name: 'Calendar' }, { kind: 'calendar', source: 'Calendar' }, { name: 'Calendar', source: 'Calendar' }];
    const half = diskOf([], { [TOLD]: JSON.stringify({ awaited: parts, refused: 'x' }) });

    const { header } = await runAt(files, '08');
    const { digest } = await runAt(half, '08');

    expect(digest).not.toContain('is in the copy now');
    expect(header).toEqual([NO_ACCESS]);
    expect(JSON.parse(files.written[TOLD] ?? '')).toEqual({ awaited: [], refused: [{ name: 'Calendar', shownIn: '2026-12-01T08:00:00.000Z', closed: true }] });
  });
});

const arrivedIn = ({ digest }: Ran): ReadonlyArray<string> => digest.split('\n').filter((line) => line.endsWith(' is in the copy now.'));
const listOf = async (files: FilesFake, sources: ReadonlyArray<unknown>, asked: ReadonlyArray<unknown> = []): Promise<void> => {
  await files.writeText(CHOSEN, JSON.stringify({ version: 1, sources, asked }));
};
const team = (name: string, ...parts: ReadonlyArray<string>): object => ({ kind: 'team', name, ...(parts.length > 0 && { parts: parts.map((part) => ({ name: part })) }) });
const EVERY_TEAM = { kind: 'team', name: 'every team', ask: { every: ['team'] } };

const withFolders = (names: ReadonlyArray<string>, texts: Readonly<Record<string, string>>): FilesFake =>
  createFilesFake({
    folders: { [WORKSPACE]: [] },
    texts: { ...FIRST_TEXTS, ...texts },
    entries: { [STORE]: names.map((name) => ({ name, isFolder: true, modifiedAt: '2026-12-01T00:00:00.000Z' })) },
  });

describe('a source that came is told one time, and only when it is there', () => {
  it('every team came when no team is missing any more', async () => {
    const files = diskOf([]);
    await listOf(files, [], [EVERY_TEAM]);
    await runAt(files, '08');
    await listOf(files, [team('Sales'), team('North')]);
    const listed = await runAt(files, '09');
    await listOf(files, [team('Sales')]);
    const north = await runAt(files, '10');
    await listOf(files, []);
    const last = await runAt(files, '11');
    const after = await runAt(files, '12');

    expect([listed, north, last, after].map((run) => arrivedIn(run))).toEqual([
      [],
      ['- North is in the copy now.'],
      // The two names come together, and each one is told one time.
      ['- Sales is in the copy now.', '- every team is in the copy now.'],
      [],
    ]);
  });

  it('a team came when each of its channels is there, and another team that starts with its name says nothing', async () => {
    const files = diskOf([team('Sales'), team('Sales (EMEA)')]);
    await runAt(files, '08');
    await nowHas(files, [team('Sales', 'Deals', 'Offers'), team('Sales (EMEA)')]);
    const listed = await runAt(files, '09');
    await nowHas(files, [team('Sales', 'Deals'), team('Sales (EMEA)')]);
    const half = await runAt(files, '10');
    await nowHas(files, [team('Sales (EMEA)')]);
    const whole = await runAt(files, '11');

    // The channel Offers is one of a team that is not whole.
    expect([listed, half, whole].map((run) => arrivedIn(run))).toEqual([[], [], ['- Sales is in the copy now.']]);
  });

  it('a source of another kind with the same name, and a source that is refused for good, is not there', async () => {
    const files = diskOf([team('North'), { kind: 'plan', name: 'North' }, calendar]);
    await runAt(files, '08');
    await nowHas(files, [{ kind: 'plan', name: 'North' }, refused]);
    const second = await runAt(files, '09');
    await nowHas(files, []);
    const third = await runAt(files, '10');

    expect(arrivedIn(second)).toEqual(['- North is in the copy now.']);
    expect(arrivedIn(third)).toEqual(['- North is in the copy now.', '- Calendar is in the copy now.']);
  });

  it('two sources of two kinds with one name, that come together, are told each', async () => {
    const files = diskOf([team('North'), { kind: 'plan', name: 'North' }]);
    await runAt(files, '08');
    await nowHas(files, []);

    expect(arrivedIn(await runAt(files, '09'))).toHaveLength(2);
  });

  it('with a list that is damaged or gone, no source came and no day is free: a later plan tells it', async () => {
    const damaged = diskOf([calendar, refusedTasks]);
    await runAt(damaged, '08');
    await damaged.writeText(CHOSEN, '{"version":1,"sour');
    const cut = await runAt(damaged, '09');
    await nowHas(damaged, [refusedTasks]);
    const again = await runAt(damaged, '10');

    const words = 'the list of the missing sources is damaged, so Ask Marcel cannot tell if your copy has each source.';
    expect([arrivedIn(cut), cut.header]).toEqual([[], [`- **Not known:** ${words}`]]);
    expect(cut.digest).toContain(`- Not known: ${words}`);
    expect(cut.plan.split('Ask Marcel cannot tell if your calendar is in the copy.')).toHaveLength(3);
    // The refusal was told before the list was damaged: it is not told a second time.
    expect([arrivedIn(again), again.header]).toEqual([['- Calendar is in the copy now.'], []]);

    const gone = createFilesFake({
      folders: { [WORKSPACE]: [] },
      texts: { ...FIRST_TEXTS, [TOLD]: JSON.stringify({ awaited: [{ ...calendar, source: 'Calendar' }], refused: [] }) },
    });
    const noList = await runAt(gone, '08');
    expect([arrivedIn(noList), noList.header]).toEqual([[], []]);
    await listOf(gone, []);
    const known = await runAt(gone, '09');
    expect(arrivedIn(known)).toEqual(['- Calendar is in the copy now.']);
  });

  it('a list that cannot be read is no whole copy', async () => {
    const files = createFilesFake({ folders: { [WORKSPACE]: [] }, texts: FIRST_TEXTS, failReadAt: [CHOSEN] });

    const { header, plan } = await runAt(files, '08');

    expect(header).toHaveLength(1);
    expect(plan).not.toContain('No meeting and no block today.');
  });

  it('a store that has no calendar calls no day free, with a list and without one', async () => {
    const whole = { [CHOSEN]: JSON.stringify({ sources: [], asked: [] }) };
    const runs = await Promise.all(
      [withFolders(['Mailbox'], whole), withFolders(['Mailbox'], {}), withFolders(['Calendar'], whole), withFolders(['Calendar'], {})].map(async (files) => runAt(files, '08'))
    );

    expect(runs.map(({ plan }) => plan.includes('No meeting and no block today.'))).toEqual([false, false, true, true]);
    expect(runs[0]?.plan).toContain('Your calendar is not in the copy.');
    expect(runs[1]?.plan).toContain('Ask Marcel cannot tell if your calendar is in the copy.');
    expect(runs.map(({ header }) => header.length)).toEqual([0, 0, 0, 0]);
  });
});

const rowOf = (more: Readonly<Record<string, unknown>>): string =>
  JSON.stringify({ version: 1, list: 'failed', place: null, day: null, kind: 'unknown', message_id: null, url: null, message: 'failed at listThreads: HTTP 429', ...more });

describe('the rows of the problem file about a source of the first copy', () => {
  const AT = '2026-12-01T07:00:00.000Z';
  const RUN = `_runs/${AT.replaceAll(':', '-')}/problems.jsonl`;
  const withRows = (sources: ReadonlyArray<unknown>, asked: ReadonlyArray<unknown>, rows: ReadonlyArray<string>): FilesFake =>
    diskOf(sources, {
      [CHOSEN]: JSON.stringify({ version: 1, sources, asked }),
      [`${STORE}/.last-update.json`]: JSON.stringify({ at: AT }),
      [`${STORE}/${RUN}`]: rows.join('\n'),
    });

  it('a missing source is not a failed one too: the plan names it one time', async () => {
    const cannotList = 'its posts could not be listed: HTTP 429';
    const files = withRows(
      [
        { kind: 'group', name: 'North', reason: BUSY },
        { kind: 'team', name: 'Sales', parts: [{ name: 'Deals', reason: cannotList }] },
        { kind: 'lists', name: 'Prices', reason: BUSY },
      ],
      [
        { kind: 'todo', name: 'every To Do list', reason: BUSY },
        { kind: 'lists', name: 'the lists of every site', reason: BUSY },
        { kind: 'site', name: 'your OneDrive', ask: { onedrive: true }, reason: BUSY },
      ],
      [
        rowOf({ source_kind: 'lists', source: 'SharePoint lists', item: 'SharePoint lists' }),
        rowOf({ source_kind: 'lists', source: 'Prices (lists)', item: 'Prices (lists)' }),
        rowOf({ source_kind: 'site', source: 'your OneDrive', item: 'your OneDrive' }),
        rowOf({ source_kind: 'group', source: 'North (group inbox)', item: 'North (group inbox)' }),
        rowOf({ source_kind: 'todo', source: 'To Do', item: 'To Do' }),
        rowOf({ source_kind: 'team', source: 'Sales', place: 'Deals', item: 'Deals', message: cannotList }),
        // These are in the store, and they did not work today.
        rowOf({ source_kind: 'team', source: 'Sales (EMEA)', item: 'Sales (EMEA)' }),
        rowOf({ source_kind: 'site', source: 'SharePoint sites', item: 'SharePoint sites' }),
        rowOf({ source_kind: 'lists', source: 'Offers (lists)', item: 'Offers (lists)' }),
        rowOf({ source_kind: 'team', source: 'Sales', place: 'General', item: 'General', message: cannotList }),
        rowOf({ source_kind: 'todo', source: 'Tasks', item: 'Tasks' }),
        rowOf({ source_kind: 'group', source: 'Northern', item: 'Northern' }),
        rowOf({ source_kind: 'plan', source: 'North', item: 'North' }),
      ]
    );

    const { header, summary } = await runAt(files, '08');

    expect(header[0]).toBe(
      '- **Not in your copy yet: North, Sales (Deals), Prices, every To Do list, the lists of every site and 1 more.** Microsoft is busy. Ask Marcel tries again by itself.'
    );
    expect(summary.failedSources).toEqual(['Sales (EMEA)', 'SharePoint sites', 'Offers (lists)', 'Sales, channel General', 'Tasks', 'Northern', 'North']);
  });

  it('a team whose other channels are still to be listed is named one time, and a channel of it that failed is a failed source', async () => {
    const cannotList = 'failed at listChannels: HTTP 429';
    const row = (more: object): string => rowOf({ source_kind: 'team', source: 'Sales', message: cannotList, ...more });
    const files = withRows(
      [{ kind: 'team', name: 'Sales', unlisted: true, reason: cannotList, parts: [{ name: 'Deals', reason: cannotList }] }],
      [],
      [
        row({ place: 'Sales', item: 'Sales' }),
        row({ place: 'Deals', item: 'Deals' }),
        row({ place: 'General', item: 'General', message: 'its posts could not be listed: HTTP 429' }),
      ]
    );

    const { header, summary } = await runAt(files, '08');

    expect(header[0]).toContain('**Not in your copy yet: Sales, Sales (Deals).**');
    expect(summary.failedSources).toEqual(['Sales, channel General']);
  });

  it('the row of a refused source is no refused file', async () => {
    const files = withRows([{ ...refused, refused: DAYS }, { kind: 'site', name: 'Offers', parts: [{ name: 'Archive', refused: DAYS }] }, ...CHATS], [], []);
    const rows = [
      rowOf({ source_kind: 'calendar', source: 'Calendar', list: 'no-access', place: 'Calendar', item: 'Calendar' }),
      rowOf({ source_kind: 'site', source: 'Offers', list: 'no-access', place: 'Archive', item: 'Archive' }),
      rowOf({ source_kind: 'site', source: 'Offers', list: 'no-access', place: 'Archive', item: 'costs.pdf' }),
      rowOf({ source_kind: 'site', source: 'Offers', list: 'no-access', place: 'Drawings', item: 'Drawings' }),
      rowOf({ source_kind: 'site', source: 'Offers', list: 'no-access', place: 'Drawings', item: 'Archive' }),
      // The chats as a whole and a full team are sources. A channel is a place, also with the name of its team.
      rowOf({ source_kind: 'chats', source: 'Chats', list: 'no-access', place: 'Chats', item: 'Chats' }),
      rowOf({ source_kind: 'team', source: 'Sales', list: 'no-access', place: 'Sales', item: 'Sales' }),
      rowOf({ source_kind: 'team', source: 'North', list: 'no-access', place: 'North', item: 'North' }),
    ];
    await files.writeText(`${STORE}/${RUN}`, rows.join('\n'));
    // An older version kept the chats as a whole as a place that nobody told.
    const place = { sourceKind: 'chats', source: 'Chats', place: 'Chats' };
    const [known, untold] = [`${HOME}/no-access-whole.json`, `${HOME}/no-access-untold.json`];
    await files.writeText(known, JSON.stringify({ places: [{ ...place, firstSeen: AT, lastSeen: AT }] }));
    await files.writeText(untold, JSON.stringify({ places: [{ ...place, shownIn: null, closed: false }] }));
    const store = createStoreFake({ indexes: { [`${STORE}/Mailbox/_meta/messages.jsonl`]: [], [`${HOME}/${SNAPSHOT}`]: [] }, files: [{ path: RUN, modifiedAt: AT }] });
    await files.writeText(COLLECT, JSON.stringify({ ok: true, startedAt: AT, endedAt: AT, sources: [], agentPlugins: [] }));
    const places = { home: HOME, storeFolder: STORE, workspace: WORKSPACE, marker: `${HOME}/store-sync.json`, plugins: [], accounted: [] };

    const changes = await createChanges({ files, store, clock: createClockFake(AT, 0), logger: createLoggerFake(), ...places })(COLLECT);

    const list = JSON.parse(changes.ok ? (files.written[changes.value.noAccessFile] ?? '') : '{}');
    expect(list.files.map(({ file }: { readonly file: string }) => file)).toEqual(['costs.pdf', 'Drawings', 'Archive']);
    expect(list.whole.map(({ source }: { readonly source: string }) => source)).toEqual(['North']);
    const kept = [known, untold].map((path) => JSON.parse(files.written[path] ?? '').places.map(({ source }: { readonly source: string }) => source));
    expect(kept).toEqual([['North'], ['North']]);
  });
});
