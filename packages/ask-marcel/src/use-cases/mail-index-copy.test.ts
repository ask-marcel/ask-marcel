import { describe, expect, it } from 'bun:test';
import type { IndexedMessage } from '../domain/message-index.ts';
import { createClockFake } from '../test-helpers/clock-fake.ts';
import { createFilesFake } from '../test-helpers/files-fake.ts';
import type { FilesFake } from '../test-helpers/files-fake.ts';
import { createLoggerFake } from '../test-helpers/logger-fake.ts';
import { createStoreFake } from '../test-helpers/store-fake.ts';
import { createChanges } from './changes.ts';
import type { DoneDeps } from './done.ts';
import { createDone } from './done.ts';

// Another run can update the store while a session is open. The mail of that update was not in the changes that the session
// read, so it must be news of the next run.
const [HOME, STORE] = ['work/.marcel', 'work/.marcel/store'];
const [INDEX, COLLECT] = [`${STORE}/Mailbox/_meta/messages.jsonl`, `${HOME}/collect.json`];
const COPY = `${HOME}/runs/2026-12-01T09-00-00Z/messages.jsonl`;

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
const textOf = (keys: ReadonlyArray<string>): string => keys.map((key) => `${JSON.stringify(mail(key))}\n`).join('');
const inText = (text: string): ReadonlyArray<IndexedMessage> => text.split('\n').flatMap((line) => (line === '' ? [] : [JSON.parse(line) as IndexedMessage]));

const places = (files: FilesFake): Omit<DoneDeps, 'agentPlugins'> & { readonly plugins: [] } => ({
  files,
  logger: createLoggerFake(),
  home: HOME,
  workspace: 'work',
  storeFolder: STORE,
  plugins: [],
});

const newDisk = (): FilesFake =>
  createFilesFake({ texts: { [`${HOME}/state.json`]: JSON.stringify({ cursor: '2026-12-01T08:00:00.000Z', snapshot: 'state/messages-2026-12-01T07-50-00Z.jsonl' }) } });

const collectAt = async (files: FilesFake, hour: string): Promise<void> => {
  await files.writeText(COLLECT, JSON.stringify({ ok: true, startedAt: `2026-12-01T${hour}:00:00.000Z`, endedAt: `2026-12-01T${hour}:05:00.000Z`, sources: [], agentPlugins: [] }));
};

// The keys of the mails that `changes` gives as news. The store reads the index and the snapshot as they are on the disk.
const newsIn = async (files: FilesFake): Promise<ReadonlyArray<string>> => {
  const { snapshot } = JSON.parse(await textAt(files, `${HOME}/state.json`)) as { readonly snapshot: string };
  const indexes = { [INDEX]: inText(await textAt(files, INDEX)), [`${HOME}/${snapshot}`]: inText(await textAt(files, `${HOME}/${snapshot}`)) };
  const changes = createChanges({
    ...places(files),
    store: createStoreFake({ indexes }),
    clock: createClockFake('2026-12-01T10:30:00.000Z', 0),
    accounted: [],
    marker: `${HOME}/store-sync.json`,
  });
  const result = await changes(COLLECT);
  if (!result.ok) throw new Error(result.error.message);
  const rows = await textAt(files, result.value.changesFile);
  return inText(rows).map(({ key }) => key);
};
const textAt = async (files: FilesFake, path: string): Promise<string> => {
  const text = await files.readText(path);
  return text.ok ? text.value : '';
};
const close = async (files: FilesFake): Promise<boolean> => {
  const done = await createDone({ ...places(files), agentPlugins: [] })(COLLECT);
  return done.ok;
};

describe('a mail that the store gets while a session is open', () => {
  it('is news of the next run, one time', async () => {
    const files = newDisk();
    await files.writeText(INDEX, textOf(['a']));
    await collectAt(files, '09');
    const first = await newsIn(files);
    await files.writeText(INDEX, textOf(['a', 'b']));
    expect(await close(files)).toBe(true);

    await collectAt(files, '10');
    const second = await newsIn(files);
    expect(files.removed).toEqual([COPY]);
    expect(await close(files)).toBe(true);
    await collectAt(files, '11');

    expect([first, second, await newsIn(files)]).toEqual([['a'], ['b'], []]);
  });

  it('is news also when the run made its changes two times', async () => {
    const files = newDisk();
    await files.writeText(INDEX, textOf(['a']));
    await collectAt(files, '09');
    await newsIn(files);
    await files.writeText(INDEX, textOf(['a', 'b']));

    expect(await newsIn(files)).toEqual(['a', 'b']);
    expect(await textAt(files, COPY)).toBe(textOf(['a', 'b']));
  });

  it('closes a run of an older version, which has no copy, with the index of the store', async () => {
    const files = newDisk();
    await files.writeText(INDEX, textOf(['a']));
    await collectAt(files, '09');

    expect(await close(files)).toBe(true);
    expect(await textAt(files, `${HOME}/state/messages-2026-12-01T09-00-00Z.jsonl`)).toBe(textOf(['a']));
  });

  it('does not close a run with a copy that cannot be read', async () => {
    const files = createFilesFake({ texts: { [INDEX]: textOf(['a']) }, failReadAt: [COPY] });
    await collectAt(files, '09');

    expect(await createDone({ ...places(files), agentPlugins: [] })(COLLECT)).toMatchObject({ ok: false, error: { step: 'copySnapshot', cause: 'read-failed' } });
  });
});
