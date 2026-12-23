import { describe, expect, it } from 'bun:test';
import type { IndexedMessage } from '../domain/message-index.ts';
import { createClockFake } from '../test-helpers/clock-fake.ts';
import { createFilesFake } from '../test-helpers/files-fake.ts';
import type { FilesFake, FilesFakeSeed } from '../test-helpers/files-fake.ts';
import { createLoggerFake } from '../test-helpers/logger-fake.ts';
import { createStoreFake } from '../test-helpers/store-fake.ts';
import type { ChangesSummary } from './changes.ts';
import { createChanges } from './changes.ts';
import { createDone } from './done.ts';
import { createPlan } from './plan.ts';
import type { StoreFile } from './ports/store.ts';

// A source that fails as a whole costs only itself: the update of the store ends well. The owner hears it in the plan and
// in the digest, for as long as it fails.
const [WORKSPACE, HOME, STORE] = ['work', 'work/.marcel', 'work/.marcel/store'];
const [INDEX, STATE, FAILED] = [`${STORE}/Mailbox/_meta/messages.jsonl`, `${HOME}/state.json`, `${HOME}/failed-sources.json`];
const [TEXT, COLLECT] = [`${HOME}/plan-text.json`, `${HOME}/collect.json`];
const SNAPSHOT = 'state/messages-2026-12-01T00-00-00Z.jsonl';
const REASON = 'transient: the server gave no answer';

// The row of a whole source, as ask-marcel-office-sync 0.3.0 writes it.
const rowOf = (source: string, more: Readonly<Record<string, unknown>> = {}): string =>
  JSON.stringify({
    version: 1,
    run: '2026-12-01T08:00:00.123Z',
    source_kind: 'chats',
    source,
    list: 'failed',
    place: null,
    day: null,
    item: source,
    kind: 'unknown',
    message: `failed at listChats: ${REASON}`,
    message_id: null,
    url: null,
    ...more,
  });

const newDisk = (more: FilesFakeSeed = {}): FilesFake =>
  createFilesFake({
    folders: { [WORKSPACE]: [] },
    ...more,
    texts: { [TEXT]: '{}', [INDEX]: '', [STATE]: JSON.stringify({ cursor: '2026-12-01T00:00:00.000Z', snapshot: SNAPSHOT }), ...more.texts },
  });

type Store = { readonly files?: ReadonlyArray<StoreFile>; readonly now?: ReadonlyArray<IndexedMessage> };
type Gate = { readonly summary: ChangesSummary; readonly digest: string };
type Ran = Gate & { readonly lines: ReadonlyArray<string> };
type Steps = { readonly changes: (store?: Store) => Promise<Gate>; readonly plan: () => Promise<ReadonlyArray<string>>; readonly done: () => Promise<void> };

const problemFileOf = (at: string): string => `${STORE}/_runs/${at.replaceAll(':', '-')}/problems.jsonl`;

// What the update of a run leaves in the store: its start in `.last-update.json`, and a problem file only with a problem.
const update = async (files: FilesFake, at: string, rows: ReadonlyArray<string>): Promise<void> => {
  await files.writeText(`${STORE}/.last-update.json`, JSON.stringify({ at, last_run: at }));
  if (rows.length > 0) await files.writeText(problemFileOf(at), `${rows.join('\n')}\n`);
};

const stepsAt = (files: FilesFake, at: string): Steps => {
  const places = { files, logger: createLoggerFake(), clock: createClockFake(at, 0), home: HOME, workspace: WORKSPACE };
  return {
    changes: async (store = {}) => {
      await files.writeText(COLLECT, JSON.stringify({ ok: true, startedAt: at, endedAt: at, sources: [], agentPlugins: [] }));
      const state = await files.readText(STATE);
      const { snapshot } = JSON.parse(state.ok ? state.value : '{}') as { readonly snapshot: string };
      const reader = createStoreFake({ indexes: { [INDEX]: store.now ?? [], [`${HOME}/${snapshot}`]: [] }, files: store.files ?? [] });
      const changes = createChanges({ ...places, store: reader, storeFolder: STORE, plugins: [], accounted: [], marker: `${HOME}/store-sync.json` });
      const result = await changes(COLLECT);
      if (!result.ok) throw new Error(result.error.message);
      return { summary: result.value, digest: files.written[result.value.digestFile] ?? '' };
    },
    // The lines on failed sources in the header of the plan that the owner gets.
    plan: async () => {
      const plan = createPlan({ ...places, reader: createStoreFake({ indexes: {} }), store: STORE, version: '0.1.0', computerZone: 'Asia/Singapore' });
      const made = await plan(COLLECT, TEXT);
      if (!made.ok) throw new Error(made.error.message);
      return (files.written[made.value.file] ?? '').split('\n').filter((line) => line.startsWith('- **Not updated: '));
    },
    done: async () => {
      const done = createDone({ files, logger: places.logger, home: HOME, workspace: WORKSPACE, storeFolder: STORE, plugins: [], agentPlugins: [] });
      expect(await done(COLLECT)).toMatchObject({ ok: true });
    },
  };
};

// One run: the update, the change gate, the plan when the gate asks for one, and the close.
const runAt = async (files: FilesFake, at: string, rows: ReadonlyArray<string>, store: Store = {}): Promise<Ran> => {
  await update(files, at, rows);
  const steps = stepsAt(files, at);
  const gate = await steps.changes(store);
  const lines = gate.summary.nothingNew ? [] : await steps.plan();
  await steps.done();
  return { ...gate, lines };
};

type Run = Parameters<typeof runAt>;
const summaryAt = async (...run: Run): Promise<ChangesSummary> => {
  const { summary } = await runAt(...run);
  return summary;
};
const digestAt = async (...run: Run): Promise<string> => {
  const { digest } = await runAt(...run);
  return digest;
};
const linesAt = async (...run: Run): Promise<ReadonlyArray<string>> => {
  const { lines } = await runAt(...run);
  return lines;
};

const [GOOD, FIRST, SECOND, THIRD] = ['2026-12-01T07:00:00.123Z', '2026-12-01T08:00:00.123Z', '2026-12-01T09:00:00.123Z', '2026-12-01T10:00:00.123Z'];
const LINE = '- **Not updated: Chats**, since 2026-12-01 16:00. Reason: Microsoft did not answer. Ask Marcel tries again by itself.';

// A store that worked, and then its chats failed for the first time.
const failingDisk = async (more: FilesFakeSeed = {}): Promise<FilesFake> => {
  const files = newDisk(more);
  await runAt(files, GOOD, []);
  await runAt(files, FIRST, [rowOf('Chats')]);
  return files;
};

describe('a source that fails as a whole', () => {
  it('makes the plan with nothing new, and the header names it with its reason and since when', async () => {
    const files = newDisk();
    expect(await summaryAt(files, GOOD, [])).toMatchObject({ nothingNew: true });

    const ran = await runAt(files, FIRST, [rowOf('Chats')]);

    expect(ran.summary).toMatchObject({ news: 0, owner: 0, nothingNew: false, failedSources: ['Chats'] });
    expect(ran.lines).toEqual([LINE]);
    expect(ran.digest).toStartWith(
      [
        `# Changes since ${GOOD}`,
        '',
        '## Tell the owner: sources that failed',
        '',
        `- Chats is not updated, since ${FIRST}. Reason: ${REASON}`,
        '',
        'Do not stop this run as one with nothing new: make the plan.',
        '',
        "News: 0. Owner's changes: 0.",
      ].join('\n')
    );
  });

  it('stands in each later plan with its first time, and the digest of a run with nothing new still says it', async () => {
    const files = await failingDisk();

    const quiet = await runAt(files, SECOND, [rowOf('Chats')]);
    expect(quiet.summary).toMatchObject({ nothingNew: true, failedSources: ['Chats'] });
    expect(quiet.digest).toContain(`- Chats is not updated, since ${FIRST}. Reason: ${REASON}\n\nNews: 0.`);

    const row = rowOf('Chats', { message: 'failed at listChats: throttled:\n too  many calls ' });
    const other = await runAt(files, THIRD, [row], { files: [{ path: 'Calendar/2026-12-02/a.md', modifiedAt: THIRD }] });
    expect(other.lines).toEqual(['- **Not updated: Chats**, since 2026-12-01 16:00. Reason: Microsoft is busy. Ask Marcel tries again by itself.']);
    expect(await stepsAt(files, THIRD).plan()).toEqual(other.lines);
  });

  it('makes the plan again one time a week, in weeks in which nothing else is new', async () => {
    const files = await failingDisk();
    const times = ['2026-12-08T08:00:00.123Z', '2026-12-08T08:00:00.124Z', '2026-12-08T09:00:00.123Z'];
    const summaries = await Array.fromAsync(times, async (at) => summaryAt(files, at, [rowOf('Chats')]));

    expect(summaries.map((summary) => summary.nothingNew)).toEqual([true, false, true]);
  });

  it('goes from the plan when the source works again, and a later failure has its own time', async () => {
    const files = await failingDisk();

    const again = await runAt(files, SECOND, []);
    expect(again.summary).toMatchObject({ nothingNew: false });
    expect(again.summary).not.toHaveProperty('failedSources');
    expect(again.lines).toEqual([]);
    expect(again.digest).toContain('- Chats does not fail any more.\n- The chats work again.');

    const quiet = await runAt(files, '2026-12-20T09:00:00.123Z', []);
    expect(quiet.summary).toMatchObject({ nothingNew: true });
    expect(quiet.digest).not.toContain('Tell the owner');
    expect(await digestAt(files, '2026-12-21T09:00:00.123Z', [rowOf('Chats')])).toContain('since 2026-12-21T09:00:00.123Z. Reason');
  });

  it('is told by itself: a second source gets its own line and time', async () => {
    const files = await failingDisk();
    const site = rowOf('Garden', { source_kind: 'site', message: 'failed at sync: no library chosen for Garden' });

    const ran = await runAt(files, SECOND, [rowOf('Chats'), site]);

    expect(ran.lines).toEqual([LINE, '- **Not updated: Garden**, since 2026-12-01 17:00. Reason: no part of it is chosen for the copy.']);
    expect(await summaryAt(files, THIRD, [site])).toMatchObject({ nothingNew: false, failedSources: ['Garden'] });
  });

  it('has an open start when it failed already at the first look', async () => {
    const files = newDisk();

    expect(await linesAt(files, FIRST, [rowOf('Chats')])).toEqual([LINE.replace('16:00.', '16:00 or earlier.')]);
    expect(await digestAt(files, SECOND, [rowOf('Chats')])).toContain(`since ${FIRST} or earlier`);
  });
});

describe('when the last update does not say it', () => {
  it('keeps the line while the update stops before its end, as with no sign-in', async () => {
    const steps = stepsAt(await failingDisk(), SECOND);

    const { summary } = await steps.changes();
    expect(summary).toMatchObject({ failedSources: ['Chats'] });
    expect(await steps.plan()).toEqual([LINE]);
  });

  it('keeps the line when the problem file cannot be read, until an update that can be read', async () => {
    const files = await failingDisk({ failReadAt: [problemFileOf(SECOND)] });

    expect(await summaryAt(files, SECOND, [rowOf('Chats')])).toMatchObject({ failedSources: ['Chats'] });
    expect(await summaryAt(files, THIRD, [])).not.toHaveProperty('failedSources');
  });

  it('keeps the state as it is, and does not write it again, when the time of the last update is damaged', async () => {
    const files = await failingDisk();
    const kept = files.written[FAILED];
    await files.writeText(`${STORE}/.last-update.json`, '{}');
    const paths: string[] = [];
    const watched: FilesFake = {
      ...files,
      writeText: async (path, text) => {
        paths.push(path);
        return files.writeText(path, text);
      },
    };

    const { summary } = await stepsAt(watched, SECOND).changes();

    expect(summary).toMatchObject({ nothingNew: true, failedSources: ['Chats'] });
    expect(paths).not.toContain(FAILED);
    expect(files.written[FAILED]).toBe(kept);
  });

  it.each([
    ['no full update yet', '{}'],
    ['a damaged file', '{"at":"soon"}'],
  ])('writes no state: %s', async (_, text) => {
    const files = newDisk({ texts: { [`${STORE}/.last-update.json`]: text } });
    const steps = stepsAt(files, FIRST);
    await steps.changes();

    expect(await steps.plan()).toEqual([]);
    expect(files.written).not.toHaveProperty([FAILED]);
  });
});

describe('a state file that is damaged', () => {
  const chats = { kind: 'chats', source: 'Chats', reason: REASON, since: GOOD, exact: true, readTo: GOOD };

  it.each(['no JSON', '{"at":"soon","sources":[]}', `{"at":"${GOOD}"}`])('is made again: %s', async (text) => {
    const files = newDisk({ texts: { [FAILED]: text } });

    expect(await linesAt(files, FIRST, [rowOf('Chats')])).toEqual([expect.stringContaining('or earlier')]);
  });

  it('loses only its damaged parts', async () => {
    const bad = [null, { ...chats, kind: 1 }, { ...chats, source: 1 }, { ...chats, reason: 1 }, { ...chats, since: 'soon' }, { ...chats, readTo: 'soon' }];
    const told = { at: GOOD, keys: [1, 'chats: Chats'] };
    const files = newDisk({ texts: { [FAILED]: JSON.stringify({ at: FIRST, sources: [chats, ...bad], told }) } });

    const { summary, digest } = await runAt(files, FIRST, []);

    expect(summary).toMatchObject({ nothingNew: true, failedSources: ['Chats'] });
    expect(digest).toContain(`since ${GOOD}. Reason`);
  });

  it.each([{ keys: ['chats: Chats'] }, { at: GOOD }, { at: GOOD, keys: 'chats: Chats' }])('with no good mark of the plan makes the plan again: %j', async (told) => {
    const files = newDisk({ texts: { [FAILED]: JSON.stringify({ at: GOOD, sources: [chats], told }) } });

    expect(await summaryAt(files, FIRST, [rowOf('Chats')])).toMatchObject({ nothingNew: false });
  });
});

const rowsOf = (files: FilesFake, { changesFile }: ChangesSummary): ReadonlyArray<unknown> =>
  (files.written[changesFile] ?? '').split('\n').flatMap((line) => (line === '' ? [] : [JSON.parse(line)]));
// The chats, or each other source, failed in two runs, and the cursor went on.
const afterGap = async (files: FilesFake, store: Store): Promise<Ran> => {
  await runAt(files, SECOND, [rowOf('Chats')]);
  return runAt(files, THIRD, [], store);
};

// The cursor goes on while a source fails. What the source brings when it works again is written then, so it is after the
// cursor, however old the item is.
describe('when the source works again', () => {
  const mail: IndexedMessage = {
    key: 'in-the-gap',
    utc: '2026-12-01T08:30:00Z',
    direction: 'received',
    from: 'Sam Lee',
    subject: 'Seeds',
    folder: 'Inbox',
    flag: '',
    categories: [],
    importance: 'normal',
    note: 'Mailbox/threads/seeds.md',
    to: [],
    position: '1/1',
  };

  it('gives each mail that came in between as news', async () => {
    const files = await failingDisk();
    const { summary } = await afterGap(files, { now: [mail] });

    expect(rowsOf(files, summary)).toEqual([expect.objectContaining({ key: 'in-the-gap', group: 'news', kind: 'new' })]);
  });

  it('gives each note of the time in between as news, also a group thread and a task', async () => {
    const [chat, event, thread, task] = ['Chats/Garden/2026-12-01.md', 'Calendar/2026-12-01/a.md', 'Group inboxes/Garden/a.md', 'To Do/Garden/undated/b.md'];
    const rows = [
      { source_kind: 'group', kind: 'changed', path: thread },
      { source_kind: 'todo', kind: 'changed', what: ['title'], key: 'T1', path: task },
    ];
    const files = await failingDisk({
      texts: {
        [`${STORE}/${thread}`]: '---\nlast_message: "2026-12-01T08:30:00Z"\n---\n',
        [`${STORE}/${task}`]: '---\ntask_id: T1\nlast_modified: "2026-12-01T08:30:00Z"\n---\n',
        [`${STORE}/_runs/third/changes.jsonl`]: rows.map((row) => JSON.stringify(row)).join('\n'),
      },
    });

    const { summary } = await afterGap(files, { files: [chat, event, thread, task, 'third/changes.jsonl'].map((path) => ({ path, modifiedAt: THIRD })) });

    expect(rowsOf(files, summary)).toEqual([chat, event, thread, task].map((path) => expect.objectContaining({ path, group: 'news' })));
  });
});

const lineOf = (readTo: string): string => `- The chats work again. Read their messages after ${readTo} in the day notes of \`Chats/\`, not only those after \`since\`.`;
// The digest of the run at `at`, which stops after its change gate.
const stoppedAt = async (files: FilesFake, at: string, rows: ReadonlyArray<string>): Promise<string> => {
  await update(files, at, rows);
  const { digest } = await stepsAt(files, at).changes();
  return digest;
};

// A run reads only the messages of a chat note after `since`, its last run. So the digest gives the time up to which the
// chats were read, until a run that had it closed.
describe('the chats that work again', () => {
  const [ROW, PENDING] = [[rowOf('Chats')], `${HOME}/pending-run.json`];
  const FOURTH = '2026-12-01T11:00:00.123Z';

  it('are read from the last good run, after two runs in which they failed, and one time only', async () => {
    const files = await failingDisk();
    await runAt(files, SECOND, ROW);

    const again = await runAt(files, THIRD, [], { files: [{ path: 'Chats/Garden/2026-12-01.md', modifiedAt: THIRD }] });
    expect(again.summary).toMatchObject({ since: SECOND, nothingNew: false });
    expect(again.digest).toContain(lineOf(GOOD));

    const later = await runAt(files, FOURTH, []);
    expect(later.summary).toMatchObject({ nothingNew: true });
    expect(later.digest).not.toContain('Tell the owner');
  });

  it('are read from the last run that closed, when a good run after it stopped', async () => {
    const files = newDisk();
    await runAt(files, GOOD, []);
    await stoppedAt(files, FIRST, []);
    await runAt(files, SECOND, ROW);

    expect(await digestAt(files, THIRD, [])).toContain(lineOf(GOOD));
  });

  it('are read from the start of the last good update, which is before the end of its run', async () => {
    const files = newDisk();
    await update(files, GOOD, []);
    await stepsAt(files, FIRST).changes();
    await stepsAt(files, FIRST).done();
    await runAt(files, SECOND, ROW);

    expect(await digestAt(files, THIRD, [])).toContain(lineOf(GOOD));
  });

  it('keep that time over a run that stopped while they failed', async () => {
    const files = await failingDisk();
    await stoppedAt(files, SECOND, ROW);

    expect(await digestAt(files, THIRD, [])).toContain(lineOf(GOOD));
  });

  it('come in each run until one closes, also with nothing new and when a run asks two times', async () => {
    const files = await failingDisk();
    expect([await stoppedAt(files, SECOND, []), await stoppedAt(files, SECOND, [])]).toEqual([expect.stringContaining(lineOf(GOOD)), expect.stringContaining(lineOf(GOOD))]);

    const next = await runAt(files, THIRD, []);
    expect(next.summary).toMatchObject({ news: 0, nothingNew: false });
    expect(next.digest).toContain(lineOf(GOOD));
    expect(await stoppedAt(files, THIRD, [])).toContain(lineOf(GOOD));
    await stepsAt(files, THIRD).done();
    expect(await digestAt(files, FOURTH, [])).not.toContain('The chats work again');
  });

  it('come again after a scheduled run that the owner did not continue', async () => {
    const files = await failingDisk();
    await runAt(files, SECOND, []);
    await files.writeText(PENDING, JSON.stringify({ run: `${HOME}/runs/2026-12-01T09-00-00Z` }));

    const next = await runAt(files, THIRD, []);
    expect(next.summary).toMatchObject({ news: 0, nothingNew: false });
    expect(next.digest).toContain(lineOf(GOOD));
    expect(await digestAt(files, FOURTH, [])).not.toContain('The chats work again');
  });

  it('keep the first time when they fail again before a run read them', async () => {
    const files = await failingDisk();
    await stoppedAt(files, SECOND, []);
    const failed = await stoppedAt(files, THIRD, ROW);
    expect(failed).not.toContain('The chats work again');

    expect(await digestAt(files, FOURTH, [])).toContain(lineOf(GOOD));
  });

  it('have a new time when they fail again after a run read them', async () => {
    const files = await failingDisk();
    await runAt(files, SECOND, []);
    await runAt(files, THIRD, ROW);

    expect(await digestAt(files, FOURTH, [])).toContain(lineOf(SECOND));
  });

  it('are read from the last run in an old workspace, in which nobody knows when the failure started', async () => {
    const files = newDisk({ texts: { [STATE]: JSON.stringify({ cursor: GOOD, snapshot: SNAPSHOT }) } });
    await runAt(files, FIRST, ROW);

    expect(await digestAt(files, SECOND, [])).toContain(lineOf(GOOD));
  });

  it('are read from the first time after some runs of an older program, which leaves the file as it is', async () => {
    const files = await failingDisk();
    await files.writeText(STATE, JSON.stringify({ cursor: '2026-12-05T08:00:00.000Z', snapshot: SNAPSHOT }));

    expect(await digestAt(files, '2026-12-05T09:00:00.123Z', [])).toContain(lineOf(GOOD));
  });

  it.each([{ readTo: 'soon' }, 'soon', null])('have no line after a damaged mark: %j', async (chatGap) => {
    const files = newDisk({ texts: { [FAILED]: JSON.stringify({ at: GOOD, sources: [], told: null, chatGap }) } });

    expect(await summaryAt(files, FIRST, [])).toMatchObject({ nothingNew: true });
  });

  it('are the only ones: another source brings its items as news', async () => {
    const files = newDisk();
    await runAt(files, GOOD, []);
    await runAt(files, FIRST, [rowOf('Garden', { source_kind: 'site' })]);

    expect(await digestAt(files, SECOND, [])).toContain('- Garden does not fail any more.\n\nDo not stop');
  });
});
