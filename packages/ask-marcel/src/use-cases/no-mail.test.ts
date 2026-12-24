import { describe, expect, it } from 'bun:test';
import type { IndexedMessage } from '../domain/message-index.ts';
import { createClockFake } from '../test-helpers/clock-fake.ts';
import { createFilesFake } from '../test-helpers/files-fake.ts';
import type { FilesFake } from '../test-helpers/files-fake.ts';
import { createLoggerFake } from '../test-helpers/logger-fake.ts';
import { createStoreFake } from '../test-helpers/store-fake.ts';
import { ok } from '../domain/result.ts';
import { createChanges } from './changes.ts';
import { createDiff } from './diff.ts';
import { createDone } from './done.ts';
import { createItems } from './items.ts';
import { createPlan } from './plan.ts';
import type { FolderEntry } from './ports/files.ts';
import type { Store } from './ports/store.ts';

// A copy that has no mail: nobody asked for it, or Microsoft refuses it for good. Each run still gives the news of the rest.
const [WORKSPACE, HOME, STORE] = ['work', 'work/.marcel', 'work/.marcel/store'];
const INDEX = `${STORE}/Mailbox/_meta/messages.jsonl`;
const [CHOSEN, COLLECT, TEXT, INPUT] = [`${STORE}/.chosen-sources.json`, `${HOME}/collect.json`, `${HOME}/plan-text.json`, `${HOME}/input.json`];
const SNAPSHOT = 'state/messages-2026-12-01T00-00-00Z.jsonl';
const DAYS = ['2026-11-28', '2026-11-29', '2026-11-30'];
const NOTE = 'SharePoint sites/Offers/Documents/plan.md';
const refusedMail = { kind: 'mailbox', name: 'Mailbox', reason: 'failed at listFolders: HTTP 403', refused: DAYS };
const busyMail = { ...refusedMail, refused: [] };
const EMPTY_LIST: ReadonlyArray<unknown> = [];

const mail: IndexedMessage = {
  key: '<a@example.test>',
  utc: '2026-11-30T10:00:00Z',
  direction: 'received',
  from: 'Sender One',
  subject: 'Offer',
  folder: 'Inbox',
  flag: '',
  categories: [],
  importance: 'normal',
  note: 'Mailbox/Offer/Offer.md',
  to: [],
  position: '1/1',
};

type Seed = {
  readonly folders: ReadonlyArray<string>;
  readonly sources?: ReadonlyArray<unknown>;
  readonly texts?: Readonly<Record<string, string>>;
  readonly isListed?: boolean;
  readonly hasIndex?: boolean;
};
const diskOf = ({ folders, sources, texts = {}, isListed = true, hasIndex = false }: Seed): FilesFake =>
  createFilesFake({
    folders: { [WORKSPACE]: [] },
    missing: hasIndex ? [] : [INDEX],
    texts: { ...(sources !== undefined && { [CHOSEN]: JSON.stringify({ version: 1, sources, asked: [] }) }), ...texts },
    entries: isListed ? { [STORE]: folders.map((name) => ({ name, isFolder: true, modifiedAt: '2026-12-01T00:00:00.000Z' })) } : {},
  });

// The store with the mail of the last run before, and with the empty snapshots of the runs of a test.
const storeAt = (files: FilesFake, hour: string, before: ReadonlyArray<IndexedMessage>): Store => {
  const store = createStoreFake({ indexes: { [`${HOME}/${SNAPSHOT}`]: before }, files: [{ path: NOTE, modifiedAt: `2026-12-01T${hour}:01:00.000Z` }] });
  const hasMail = async (path: string): Promise<boolean> => {
    const there = await files.exists(path);
    return path === INDEX && there.ok && there.value;
  };
  return { ...store, readMessageIndex: async (path) => ((await hasMail(path)) || files.written[path] === '' ? ok({ messages: [], badLines: 0 }) : store.readMessageIndex(path)) };
};
const deps = (files: FilesFake, hour: string, before: ReadonlyArray<IndexedMessage> = []) =>
  ({
    files,
    store: storeAt(files, hour, before),
    reader: storeAt(files, hour, before),
    clock: createClockFake(`2026-12-01T${hour}:10:00.000Z`, 0),
    logger: createLoggerFake(),
    workspace: WORKSPACE,
    home: HOME,
    storeFolder: STORE,
  }) as const;

const folderOf = (name: string): FolderEntry => ({ name, isFolder: true, modifiedAt: '2026-11-30T09:00:00.000Z' });

const moveOf = (thread: string): object => ({ thread, folder: 'Archive', rule: null, summary: 'The offer is closed.' });
const collectAt = async (files: FilesFake, hour: string): Promise<void> => {
  const collect = { ok: true, startedAt: `2026-12-01T${hour}:00:00.000Z`, endedAt: `2026-12-01T${hour}:05:00.000Z`, sources: [], agentPlugins: [] };
  await files.writeText(COLLECT, JSON.stringify(collect));
};

const changesAt = async (files: FilesFake, hour: string, before?: ReadonlyArray<IndexedMessage>): ReturnType<ReturnType<typeof createChanges>> => {
  await collectAt(files, hour);
  return createChanges({ ...deps(files, hour, before), marker: `${HOME}/store-sync.json`, plugins: [], accounted: [] })(COLLECT);
};

type Ran = { readonly news: number; readonly digest: string; readonly plan: string; readonly cleanUp: string; readonly isClosed: boolean };
const runAt = async (files: FilesFake, hour: string, text: object = {}): Promise<Ran> => {
  const changes = await changesAt(files, hour);
  if (!changes.ok) throw new Error(changes.error.message);
  await files.writeText(TEXT, JSON.stringify(text));
  const made = await createPlan({ ...deps(files, hour), store: STORE, version: '0.4.0', computerZone: 'UTC' })(COLLECT, TEXT);
  if (!made.ok) throw new Error(made.error.message);
  const done = await createDone({ ...deps(files, hour), plugins: [], agentPlugins: [] })(COLLECT);
  const [digest = '', plan = ''] = [files.written[changes.value.digestFile], files.written[made.value.file]];
  return { news: changes.value.news, digest, plan, cleanUp: made.value.cleanUp, isClosed: done.ok };
};

const ABSENT = 'Your mail is not in the copy.';
const REFUSED = 'Ask Marcel has no access to your mail.';

describe('a copy with no mail', () => {
  it.each([['SharePoint sites'], ['Teams'], ['To Do'], ['Calendar'], ['Chats'], ['Planner']])(
    'with only %s gives its news in each run, and the plan says that it has no mail',
    async (folder) => {
      const files = diskOf({ folders: [folder], sources: [] });

      const first = await runAt(files, '08');
      const second = await runAt(files, '10');

      expect([first.isClosed, second.isClosed]).toEqual([true, true]);
      expect([first.news, second.news]).toEqual([0, 1]);
      for (const { digest, plan, cleanUp } of [first, second]) {
        expect(digest).toContain(`\n\n${ABSENT} Never say that there was no new mail.\n`);
        expect(plan).toContain(`\n- **${ABSENT}** This plan knows nothing of it.\n`);
        expect(plan).toContain('\n- Mail clean-up: none, because the copy has no mail\n');
        expect(cleanUp).toBe('none: the copy has no mail');
      }
      expect(second.digest).toContain(NOTE);
    }
  );

  it('a mailbox that Microsoft refuses for good is named so in each plan, and one that is still to come only as such', async () => {
    const refused = diskOf({ folders: ['Calendar'], sources: [refusedMail] });
    const runs = [await runAt(refused, '08'), await runAt(refused, '10')];

    for (const { digest, plan } of runs) {
      expect(digest).toContain(`${REFUSED} Never say that there was no new mail.`);
      expect(plan).toContain(`- **${REFUSED}** This plan knows nothing of it.`);
    }

    const { digest, plan, cleanUp } = await runAt(diskOf({ folders: ['Calendar'], sources: [busyMail] }), '08');
    expect(plan).toContain('- **Not in your copy yet: Mailbox.**');
    expect(plan).not.toContain('knows nothing of it');
    expect(digest).toContain('Your mail is not in the copy yet. Never say that there was no new mail.');
    expect(cleanUp).toBe('none: the copy has no mail');
  });

  it('mail that is there in part is mail: no plan says that the copy has none', async () => {
    const { digest, plan, cleanUp } = await runAt(diskOf({ folders: ['Mailbox'], sources: [busyMail], hasIndex: true }), '08');

    expect(plan).toContain('- **Not in your copy yet: Mailbox.**');
    expect([digest.includes('Never say that there was no new mail.'), cleanUp]).toEqual([false, 'missing']);
  });

  it('mail moves of the agent stop no plan: it leaves them out, and says why', async () => {
    const cleanUp = { moves: [moveOf('a'), moveOf('b')], stay: [], otherMoves: [{ ...moveOf('c'), from: 'Projects' }] };
    const files = diskOf({ folders: ['Teams'], sources: [] });

    const ran = await runAt(files, '08', { cleanUp });

    expect(ran.cleanUp).toBe('none: the copy has no mail. Mail moves left out: 3. Give no `cleanUp`');
    expect(ran.plan).toContain('\n- Mail clean-up: none, because the copy has no mail\n');
    expect(ran.plan).not.toContain('## Mail clean-up');
    expect(JSON.parse(files.written[`${HOME}/runs/2026-12-01T08-00-00Z/moves.json`] ?? '')).toMatchObject({ moves: [] });
  });

  it('with an empty clean-up of the agent the plan says the same, and it has no table of it', async () => {
    const { plan, cleanUp } = await runAt(diskOf({ folders: ['Teams'], sources: [] }), '08', { cleanUp: {} });

    expect(cleanUp).toBe('none: the copy has no mail');
    expect(plan).not.toContain('## Mail clean-up');
  });

  it('the same for a copy that has no source yet', async () => {
    const { plan } = await runAt(diskOf({ folders: ['.git', '_runs'], sources: [{ ...refusedMail, kind: 'chats', name: 'Chats' }] }), '08');

    expect(plan).toContain(ABSENT);
  });

  it.each([
    ['its mail lost its index', { folders: ['Mailbox', 'Calendar'], sources: EMPTY_LIST }],
    ['the sync tool keeps no list', { folders: ['Teams'] }],
    ['its folder cannot be listed', { folders: ['Teams'], sources: EMPTY_LIST, isListed: false }],
  ])('a store stops the run as before when %s', async (_why, seed) => {
    const result = await changesAt(diskOf(seed), '08');

    expect(result).toEqual({ ok: false, error: { step: 'readMessageIndex', cause: 'not-found', message: `no message index in the store (no such path: ${INDEX})` } });
  });

  it('mail that the owner took out of the copy is not called deleted', async () => {
    const texts = { [`${HOME}/state.json`]: JSON.stringify({ cursor: '2026-12-01T00:00:00.000Z', snapshot: SNAPSHOT }) };
    const files = diskOf({ folders: ['Teams'], sources: [], texts });

    const result = await changesAt(files, '08', [mail]);

    expect(result).toMatchObject({ ok: true, value: { news: 1, owner: 0 } });
  });

  it('a draft of an earlier run is not called deleted: it stays open, and `diff` says that it could not compare it', async () => {
    const SNAPSHOTS = `${HOME}/learn/snapshots`;
    const shotAt = (stamp: string, takenAt: string, id: string): Readonly<Record<string, string>> => ({
      [`${SNAPSHOTS}/${stamp}/meta.json`]: JSON.stringify({ signature: 'Owner Name', takenAt }),
      [`${SNAPSHOTS}/${stamp}/moves.json`]: '[]',
      [`${SNAPSHOTS}/${stamp}/${Buffer.from(id).toString('hex')}.json`]: JSON.stringify({
        id,
        internetMessageId: `<${id}@mail>`,
        subject: `Re: ${id}`,
        to: [],
        cc: [],
        text: 'Hello',
      }),
    });
    const [older, last] = ['2026-11-29T08-00-00Z', '2026-11-30T08-00-00Z'];
    const files = createFilesFake({
      texts: {
        ...shotAt(older, '2026-11-29T09:00:00.000Z', 'draft-0'),
        ...shotAt(last, '2026-11-30T09:00:00.000Z', 'draft-1'),
        [CHOSEN]: JSON.stringify({ version: 1, sources: [], asked: [] }),
      },
      missing: [INDEX],
      folders: {
        [`${SNAPSHOTS}/${older}`]: ['meta.json', 'moves.json', `${Buffer.from('draft-0').toString('hex')}.json`],
        [`${SNAPSHOTS}/${last}`]: ['meta.json', 'moves.json', `${Buffer.from('draft-1').toString('hex')}.json`],
      },
      entries: { [STORE]: [folderOf('Teams')], [SNAPSHOTS]: [folderOf(older), folderOf(last)] },
    });
    await collectAt(files, '08');

    const result = await createDiff(deps(files, '08'))(COLLECT);

    expect(result).toMatchObject({ ok: true, value: { facts: 0 } });
    // The run after the older snapshot said it already.
    expect(result.ok && result.value.notCompared).toEqual([{ id: 'draft-1', subject: 'Re: draft-1', why: 'no-mail' }]);
    expect(Object.keys(files.written).filter((path) => path.startsWith(SNAPSHOTS))).toEqual([]);
  });

  it.each([
    ['nobody asked for it', EMPTY_LIST, 'your mail is not in the copy. Leave the item open, or close it by chat or other'],
    ['Microsoft refuses it', [refusedMail], 'Ask Marcel has no access to your mail. Leave the item open, or close it by chat or other'],
  ])('a close "by mail" says why it has no proof when %s', async (_why, sources, words) => {
    const item = {
      id: 1,
      kind: 'action',
      state: 'open',
      title: 'Offer',
      due: null,
      who: null,
      keys: { thread: 'C1' },
      links: {},
      since: DAYS[0],
      updated: DAYS[0],
      closed: null,
      why: null,
    };
    const operations = [{ op: 'close', id: 1, state: 'done', by: 'mail', why: 'sent' }];
    const texts = { [`${HOME}/items.json`]: JSON.stringify({ nextId: 2, items: [item] }), [INPUT]: JSON.stringify({ operations }) };

    const result = await createItems(deps(diskOf({ folders: ['Teams'], sources, texts }), '08')).apply(INPUT);

    expect(result).toEqual({ ok: false, error: { step: 'items', cause: 'not-found', message: `cannot prove a reply by mail: ${words}` } });
  });
});
