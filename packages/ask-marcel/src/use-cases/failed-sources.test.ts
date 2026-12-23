import { describe, expect, it } from 'bun:test';
import type { IndexedMessage } from '../domain/message-index.ts';
import { createClockFake } from '../test-helpers/clock-fake.ts';
import { createFilesFake } from '../test-helpers/files-fake.ts';
import type { FilesFake } from '../test-helpers/files-fake.ts';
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
const [INDEX, STATE] = [`${STORE}/Mailbox/_meta/messages.jsonl`, `${HOME}/state.json`];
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

const newDisk = (): FilesFake =>
  createFilesFake({
    folders: { [WORKSPACE]: [] },
    texts: { [TEXT]: '{}', [INDEX]: '', [STATE]: JSON.stringify({ cursor: '2026-12-01T00:00:00.000Z', snapshot: SNAPSHOT }) },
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
const LINE = `- **Not updated: Chats**, since 2026-12-01 16:00. Reason: ${REASON}`;

// A store that worked, and then its chats failed for the first time.
const failingDisk = async (): Promise<FilesFake> => {
  const files = newDisk();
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
        'The last plan does not say this: make the plan in this run, also with no other news.',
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
    expect(other.lines).toEqual(['- **Not updated: Chats**, since 2026-12-01 16:00. Reason: throttled: too many calls']);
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
    expect(again.digest).toContain('- Chats does not fail any more.\n\nThe last plan does not say this');

    const quiet = await runAt(files, '2026-12-20T09:00:00.123Z', []);
    expect(quiet.summary).toMatchObject({ nothingNew: true });
    expect(quiet.digest).not.toContain('Tell the owner');
    expect(await digestAt(files, '2026-12-21T09:00:00.123Z', [rowOf('Chats')])).toContain('since 2026-12-21T09:00:00.123Z. Reason');
  });

  it('is told by itself: a second source gets its own line and time', async () => {
    const files = await failingDisk();
    const site = rowOf('Garden', { source_kind: 'site', message: 'failed at sync: no library chosen for Garden' });

    const ran = await runAt(files, SECOND, [rowOf('Chats'), site]);

    expect(ran.lines).toEqual([LINE, '- **Not updated: Garden**, since 2026-12-01 17:00. Reason: no library chosen for Garden']);
    expect(await summaryAt(files, THIRD, [site])).toMatchObject({ nothingNew: false, failedSources: ['Garden'] });
  });

  it('has an open start when it failed already at the first look', async () => {
    const files = newDisk();

    expect(await linesAt(files, FIRST, [rowOf('Chats')])).toEqual([`- **Not updated: Chats**, since 2026-12-01 16:00 or earlier. Reason: ${REASON}`]);
    expect(await digestAt(files, SECOND, [rowOf('Chats')])).toContain(`since ${FIRST} or earlier`);
  });
});
