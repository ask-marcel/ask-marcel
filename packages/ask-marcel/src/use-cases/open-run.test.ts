import { describe, expect, it } from 'bun:test';
import type { IndexedMessage } from '../domain/message-index.ts';
import { createClockFake } from '../test-helpers/clock-fake.ts';
import { createFilesFake } from '../test-helpers/files-fake.ts';
import type { FilesFake } from '../test-helpers/files-fake.ts';
import { createLoggerFake } from '../test-helpers/logger-fake.ts';
import { createStoreFake } from '../test-helpers/store-fake.ts';
import { createChanges } from './changes.ts';
import type { Done } from './done.ts';
import { createDone } from './done.ts';
import type { FolderEntry } from './ports/files.ts';
import { createTidy } from './tidy.ts';

// Each run writes its collect to the same file, `collect-last.json`. A scheduled run can start while a session is open. No
// close may then hide a mail that no run told.
const [HOME, STORE] = ['work/.marcel', 'work/.marcel/store'];
const [INDEX, LAST, STATE] = [`${STORE}/Mailbox/_meta/messages.jsonl`, `${HOME}/collect-last.json`, `${HOME}/state.json`];
const OLD_STATE = JSON.stringify({ cursor: '2026-12-01T08:00:00.000Z', snapshot: 'state/messages-2026-12-01T07-50-00Z.jsonl' });

const mail = (key: string): IndexedMessage => ({
  key,
  utc: '2026-12-01T08:30:00Z',
  direction: 'received',
  from: 'Sam Lee',
  subject: `Subject ${key}`,
  folder: 'Inbox',
  flag: '',
  categories: [],
  importance: 'normal',
  note: `Mailbox/threads/${key}/${key}.md`,
  to: [],
  position: '1/1',
});
const inText = (text: string): ReadonlyArray<IndexedMessage> => text.split('\n').flatMap((line) => (line === '' ? [] : [JSON.parse(line) as IndexedMessage]));
const stampAt = (hour: string): string => `2026-12-01T${hour}-00-00Z`;
const ownCollect = (hour: string): string => `${HOME}/runs/${stampAt(hour)}/collect.json`;
const folder = (name: string): FolderEntry => ({ name, isFolder: true, modifiedAt: '2026-12-01T09:00:00.000Z' });

type Disk = { readonly files: FilesFake; readonly runs: FolderEntry[] };
const newDisk = (state = OLD_STATE): Disk => {
  const runs: FolderEntry[] = [folder('notes')];
  return { files: createFilesFake({ entries: { [`${HOME}/runs`]: runs }, texts: state === '' ? {} : { [STATE]: state } }), runs };
};
const textAt = async (files: FilesFake, path: string): Promise<string> => {
  const text = await files.readText(path);
  return text.ok ? text.value : '';
};

// `collect` at an hour, with the mails that the store holds then.
const collect = async ({ files }: Disk, hour: string, keys: ReadonlyArray<string>): Promise<void> => {
  await files.writeText(INDEX, keys.map((key) => `${JSON.stringify(mail(key))}\n`).join(''));
  await files.writeText(LAST, JSON.stringify({ ok: true, startedAt: `2026-12-01T${hour}:00:00.000Z`, endedAt: `2026-12-01T${hour}:05:00.000Z`, sources: [], agentPlugins: [] }));
};
const places = (files: FilesFake): { readonly files: FilesFake; readonly home: string; readonly storeFolder: string; readonly workspace: string; readonly plugins: [] } => ({
  files,
  home: HOME,
  storeFolder: STORE,
  workspace: 'work',
  plugins: [],
});
// `changes` on the last collect: the keys of the mails that it gives as news.
const changes = async ({ files, runs }: Disk): Promise<ReadonlyArray<string>> => {
  const { snapshot = '' } = JSON.parse((await textAt(files, STATE)) || '{}') as { readonly snapshot?: string };
  const indexes = { [INDEX]: inText(await textAt(files, INDEX)), [`${HOME}/${snapshot}`]: inText(await textAt(files, `${HOME}/${snapshot}`)) };
  const deps = {
    store: createStoreFake({ indexes }),
    clock: createClockFake('2026-12-01T12:30:00.000Z', 0),
    logger: createLoggerFake(),
    accounted: [],
    marker: `${HOME}/store-sync.json`,
  };
  const found = await createChanges({ ...places(files), ...deps })(LAST);
  if (!found.ok) throw new Error(found.error.message);
  if (runs.every(({ name }) => name !== found.value.stamp)) runs.push(folder(found.value.stamp));
  return inText(await textAt(files, found.value.changesFile)).map(({ key }) => key);
};
const done = async ({ files }: Disk, path: string): ReturnType<Done> => createDone({ ...places(files), logger: createLoggerFake(), agentPlugins: [] })(path);

// The refusal names no run to close: the caller can be a third one, whose close would hide the news of the open one.
const refused = (why: string, next: string): Awaited<ReturnType<Done>> => {
  const own = 'When your run has a plan, close it with the `collect.json` in its own folder. When it has none,';
  const message = `the collect that started at 2026-12-01T10:00:00.000Z cannot close: ${why}, and it can be the one of another run. ${own} ${next}`;
  return { ok: false, error: { step: 'done', cause: 'not-told', message } };
};
// The plan of a run writes its move list.
const plan = async ({ files }: Disk, hour: string): Promise<unknown> => files.writeText(`${HOME}/runs/${stampAt(hour)}/moves.json`, '{}');

describe('a scheduled run that starts while a session is open', () => {
  it('and stops before its changes: the session cannot close that collect, and closes its own one', async () => {
    const disk = newDisk();
    await collect(disk, '09', ['a']);
    expect(await changes(disk)).toEqual(['a']);
    await collect(disk, '10', ['a', 'b']);

    expect(await done(disk, LAST)).toEqual(refused('no `changes` ran for it', 'run `changes` with this collect first.'));
    expect(disk.files.written[STATE]).toBeUndefined();

    expect(await done(disk, ownCollect('09'))).toMatchObject({ ok: true, value: { moved: true, cursor: '2026-12-01T09:05:00.000Z' } });
    await collect(disk, '11', ['a', 'b']);
    expect(await changes(disk)).toEqual(['b']);
  });

  it('and stops after its changes: the session closes its own collect, and the next run gives that mail', async () => {
    const disk = newDisk();
    await collect(disk, '09', ['a']);
    await changes(disk);
    await collect(disk, '10', ['a', 'b']);
    expect(await changes(disk)).toEqual(['a', 'b']);

    expect(await done(disk, LAST)).toEqual(refused('no plan tells its news', 'make the plan of this collect first.'));
    await plan(disk, '09');
    expect(await done(disk, ownCollect('09'))).toMatchObject({ ok: true });
    await collect(disk, '11', ['a', 'b']);
    expect(await changes(disk)).toEqual(['b']);
  });

  it('does not close when a third run is open, and names none of them', async () => {
    const disk = newDisk('');
    await collect(disk, '08', ['a']);
    await changes(disk);
    await plan(disk, '08');
    await collect(disk, '09', ['a', 'b']);
    await changes(disk);
    await collect(disk, '10', ['a', 'b']);

    expect(await done(disk, LAST)).toEqual(refused('no `changes` ran for it', 'run `changes` with this collect first.'));
    expect(await done(disk, ownCollect('08'))).toMatchObject({ ok: true });
    await collect(disk, '11', ['a', 'b']);
    expect(await changes(disk)).toEqual(['b']);
  });

  it('closes after its plan, which tells the news of a session that stopped before its own plan', async () => {
    const disk = newDisk();
    await collect(disk, '09', ['a']);
    await changes(disk);
    await collect(disk, '10', ['a', 'b']);
    expect(await done(disk, LAST)).toMatchObject({ ok: false });

    expect(await changes(disk)).toEqual(['a', 'b']);
    await plan(disk, '10');
    expect(await done(disk, LAST)).toMatchObject({ ok: true });
  });

  it('closes with no plan when it has nothing new', async () => {
    const disk = newDisk();
    await disk.files.writeText(`${HOME}/state/messages-2026-12-01T07-50-00Z.jsonl`, '');
    await collect(disk, '09', []);
    await changes(disk);
    await collect(disk, '10', []);
    await changes(disk);

    expect(await done(disk, LAST)).toMatchObject({ ok: true });
  });

  it('does not close beside an open run of an older version, which kept no collect', async () => {
    const disk = newDisk();
    disk.runs.push(folder(stampAt('09')), folder(stampAt('07')));
    await collect(disk, '10', ['a']);
    await disk.files.writeText(`${HOME}/runs/${stampAt('07')}/changes-summary.json`, '{}');
    expect(await done(disk, LAST)).toMatchObject({ ok: true });

    const other = newDisk();
    other.runs.push(folder(stampAt('09')));
    await collect(other, '10', ['a']);
    await other.files.writeText(`${HOME}/runs/${stampAt('09')}/changes-summary.json`, '{}');
    expect(await done(other, LAST)).toMatchObject({ ok: false, error: { cause: 'not-told' } });
  });
});

// Two runs step by step. A run does its steps one after the other, and it can stop after each one.
const ordersOf = (first: number, second: number): ReadonlyArray<string> => {
  if (first === 0 || second === 0) return ['A'.repeat(first) + 'B'.repeat(second)];
  const [endA, endB] = [ordersOf(first - 1, second), ordersOf(first, second - 1)];
  return [...endA.map((order) => `${order}A`), ...endB.map((order) => `${order}B`)];
};
const COUNTS = [1, 2, 3, 4].flatMap((first) => [1, 2, 3, 4].map((second) => [first, second] as const));

// Each collect finds one more mail.
type Story = { readonly disk: Disk; readonly mails: string[]; readonly told: Set<string>; readonly hours: Map<string, string> };
const hourOf = ({ mails }: Story): string => String(mails.length + 8).padStart(2, '0');
const STEPS: ReadonlyArray<(story: Story, run: string) => Promise<void>> = [
  async (story) => {
    story.mails.push(`mail${story.mails.length}`);
    await collect(story.disk, hourOf(story), story.mails);
  },
  async (story, run) => {
    story.hours.set(run, hourOf(story));
    await changes(story.disk);
  },
  async ({ disk, told, hours }, run) => {
    const hour = hours.get(run) ?? '';
    await plan(disk, hour);
    const news = await textAt(disk.files, `${HOME}/runs/${stampAt(hour)}/changes.jsonl`);
    for (const { key } of inText(news)) told.add(key);
  },
  // The worst way: a run gives the common file first, and its own one after a refusal.
  async ({ disk, hours }, run) => {
    const closed = await done(disk, LAST);
    if (!closed.ok) await done(disk, ownCollect(hours.get(run) ?? ''));
  },
];

// The mails that no plan told after one more full run.
const lostIn = async (order: string): Promise<ReadonlyArray<string>> => {
  const story: Story = { disk: newDisk(), mails: [], told: new Set(), hours: new Map() };
  const all = `${order}CCCC`;
  for (const [index, run] of [...all].entries()) {
    const before = [...all.slice(0, index)].filter((one) => one === run);
    await STEPS[before.length]?.(story, run);
  }
  return story.mails.filter((key) => !story.told.has(key));
};

describe('two runs in each order, which can stop after each step', () => {
  it.each(['ADDAABADD', 'BABADABAB', 'AABBDBBAA', 'DADAADABDBB'])('lose no mail beside a third run: %s', async (order) => {
    expect(await lostIn(order)).toEqual([]);
  });

  it.each(COUNTS)('lose no mail, with %d steps of the one and %d of the other', async (first, second) => {
    const lost = await Array.fromAsync(ordersOf(first, second), async (order) => {
      const mails = await lostIn(order);
      return mails.map((key) => `${order}: ${key}`);
    });

    expect(lost.flat()).toEqual([]);
  });
});

describe('a collect with no changes of its own', () => {
  it('does not close after a run that closed: two sessions can have had one run, and this can be a third one', async () => {
    const disk = newDisk();
    await collect(disk, '09', ['a']);
    await changes(disk);
    await plan(disk, '09');
    await done(disk, ownCollect('09'));
    await collect(disk, '10', ['a', 'b']);

    expect(await done(disk, LAST)).toEqual(refused('no `changes` ran for it', 'run `changes` with this collect first.'));
    expect(await done(disk, ownCollect('09'))).toMatchObject({ ok: true, value: { moved: false } });
  });

  it('closes as before beside a run that cannot be closed, because its collect did not update the store', async () => {
    const disk = newDisk();
    await collect(disk, '09', ['a']);
    const text = await textAt(disk.files, LAST);
    await disk.files.writeText(LAST, text.replace('"ok":true', '"ok":false'));
    await changes(disk);
    await collect(disk, '10', ['a']);

    expect(await done(disk, LAST)).toMatchObject({ ok: true });
  });

  it('closes as before beside a run folder with no changes, or with a collect that cannot be read', async () => {
    const disk = newDisk();
    await collect(disk, '10', ['a']);
    disk.runs.push(folder(stampAt('08')), folder(stampAt('09')));
    await disk.files.writeText(ownCollect('08'), await textAt(disk.files, LAST));
    await disk.files.writeText(`${HOME}/runs/${stampAt('09')}/changes-summary.json`, '{}');
    await disk.files.writeText(ownCollect('09'), '{ damaged');

    expect(await done(disk, LAST)).toMatchObject({ ok: true });
  });
});

const tidy = async ({ files }: Disk): Promise<ReadonlyArray<string>> => {
  const tidied = await createTidy({ files, clock: createClockFake('2026-12-06T09:00:00.000Z', 0), logger: createLoggerFake(), home: HOME })([], { deleteArchives: false });
  return tidied.ok ? tidied.value.deleted : ['failed'];
};

describe('the folder of a run that is not closed', () => {
  it('stays after two days, and goes when a later run closed', async () => {
    const disk = newDisk();
    await collect(disk, '09', ['a']);
    await changes(disk);
    disk.runs.push(folder(stampAt('07')));
    expect(await tidy(disk)).toEqual([`runs/${stampAt('07')}`]);

    await collect(disk, '10', ['a']);
    await changes(disk);
    await plan(disk, '10');
    await done(disk, ownCollect('10'));
    // The run that closed last stays too: its second phase can still come.
    expect(await tidy(disk)).toEqual([`runs/${stampAt('09')}`, `runs/${stampAt('07')}`]);
  });

  it('stays before the first close', async () => {
    const disk = newDisk('');
    await collect(disk, '09', ['a']);
    await changes(disk);

    expect(await tidy(disk)).toEqual([]);
  });
});
