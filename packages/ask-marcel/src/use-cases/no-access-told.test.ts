import { describe, expect, it } from 'bun:test';
import { createClockFake } from '../test-helpers/clock-fake.ts';
import type { FilesFake, FilesFakeSeed } from '../test-helpers/files-fake.ts';
import { createFilesFake } from '../test-helpers/files-fake.ts';
import { createLoggerFake } from '../test-helpers/logger-fake.ts';
import { createProcessesFake } from '../test-helpers/processes-fake.ts';
import { createStoreFake } from '../test-helpers/store-fake.ts';
import { createChanges } from './changes.ts';
import { createCollect } from './collect.ts';
import { startUntold } from './find-no-access.ts';
import { createDone } from './done.ts';
import { createPlan } from './plan.ts';

// A chat or channel that refuses the owner comes in each update. The owner must hear of it one time, in a plan.
const [WORKSPACE, HOME, STORE] = ['work', 'work/.marcel', 'work/.marcel/store'];
const [TEXT, UNTOLD, INDEX] = [`${HOME}/plan-text.json`, `${HOME}/no-access-untold.json`, `${STORE}/Mailbox/_meta/messages.jsonl`];

const placeRow = (kind: string, source: string, place: string): string =>
  JSON.stringify({
    version: 1,
    source_kind: kind,
    source,
    list: 'no-access',
    place,
    day: null,
    item: place,
    kind: 'accessDenied',
    message: 'no access',
    message_id: null,
    url: null,
  });
const BUDGET = placeRow('chats', 'Chats', 'Budget');
const GENERAL = placeRow('team', 'Garden', 'General');

type Look = { readonly nothingNew: boolean; readonly places: ReadonlyArray<string>; readonly digest: string };
type Run = { readonly changes: () => Promise<Look>; readonly plan: () => Promise<string>; readonly done: () => Promise<void> };

const newFiles = (more: FilesFakeSeed = {}): FilesFake => createFilesFake({ ...more, texts: { [TEXT]: '{}', [INDEX]: '', ...more.texts }, folders: { [WORKSPACE]: [] } });

// A run at an hour of 23 December 2026. Its update writes these rows, and with none it writes no problem file.
const runAt = async (files: FilesFake, hour: number, rows: ReadonlyArray<string>): Promise<Run> => {
  const [clockHour, stamp] = [String(hour).padStart(2, '0'), `2026-12-23T${String(hour).padStart(2, '0')}-00-00.000Z`];
  const time = (minute: string): string => `2026-12-23T${clockHour}:${minute}:00.000Z`;
  const [collectFile, problems] = [`${HOME}/collect-${hour}.json`, `_runs/${stamp}/problems.jsonl`];
  await files.writeText(collectFile, JSON.stringify({ ok: true, startedAt: time('00'), endedAt: time('10'), sources: [] }));
  await files.writeText(`${STORE}/${problems}`, rows.join('\n'));
  const listed = rows.length === 0 ? [] : [{ path: problems, modifiedAt: time('05') }];
  const store = createStoreFake({
    indexes: { [INDEX]: [], ...Object.fromEntries([1, 2].map((ago) => [`${HOME}/state/messages-2026-12-23T${String(hour - ago).padStart(2, '0')}-00-00Z.jsonl`, []])) },
    files: listed,
    outputs: { [`${STORE}/_runs`]: [] },
  });
  const [logger, clock, places] = [createLoggerFake(), createClockFake(time('15'), 0), { workspace: WORKSPACE, home: HOME, store: STORE }];
  return {
    changes: async () => {
      const deps = { files, clock, logger, workspace: WORKSPACE, home: HOME, store, storeFolder: STORE, marker: `${HOME}/store-sync.json`, plugins: [], accounted: [] };
      const found = await createChanges(deps)(collectFile);
      if (!found.ok) throw new Error(found.error.message);
      const list = JSON.parse(files.written[found.value.noAccessFile] ?? '{}') as { readonly whole: ReadonlyArray<{ readonly place: string }> };
      return { nothingNew: found.value.nothingNew, places: list.whole.map(({ place }) => place), digest: files.written[found.value.digestFile] ?? '' };
    },
    plan: async () => {
      const plan = await createPlan({ files, reader: store, clock, logger, ...places, version: '0.1.0', computerZone: 'UTC' })(collectFile, TEXT);
      if (!plan.ok) throw new Error(plan.error.message);
      return files.written[plan.value.file] ?? '';
    },
    done: async () => {
      const done = createDone({ files, logger, home: HOME, workspace: WORKSPACE, storeFolder: STORE, plugins: [], agentPlugins: [] });
      expect(await done(collectFile)).toMatchObject({ ok: true });
    },
  };
};

// The first run, and one more: the baseline is over.
const started = async (more?: FilesFakeSeed): Promise<FilesFake> => {
  const files = newFiles(more);
  const first = await runAt(files, 1, []);
  await first.changes();
  await first.done();
  return files;
};

const NOTHING = { nothingNew: true, places: [] };

describe('a full chat or channel that refuses the owner', () => {
  it('makes the plan when nothing else is new, one time, and the digest names it', async () => {
    const files = await started();
    const run = await runAt(files, 2, [BUDGET, GENERAL]);
    const look = await run.changes();

    expect(look).toMatchObject({ nothingNew: false, places: ['Budget', 'General'] });
    expect(look.digest).toContain(
      '\n\n## Tell the owner: new chats and channels that refuse the owner\n\n- Chats: Budget\n- Garden: General\n\nDo not stop this run as one with nothing new: make the plan.\n\nNews: 0.'
    );
    expect(await run.plan()).toContain('2 chats or channels');
    await run.done();

    const next = await runAt(files, 3, [BUDGET, GENERAL]);
    const later = await next.changes();
    expect(later).toMatchObject(NOTHING);
    expect(later.digest).not.toContain('refuse');
  });

  it('comes again when the run closed with no plan, until a plan named it', async () => {
    const files = await started();
    for (const hour of [2, 3]) {
      const run = await runAt(files, hour, [BUDGET]);
      expect(await run.changes()).toMatchObject({ nothingNew: false, places: ['Budget'] });
      await run.done();
    }
    expect(files.written[UNTOLD]).toContain('Budget');
    const last = await runAt(files, 4, [BUDGET, GENERAL]);
    expect(await last.changes()).toMatchObject({ places: ['Budget', 'General'] });
    await last.plan();
    await last.done();

    const after = await runAt(files, 5, [BUDGET, GENERAL]);
    expect(await after.changes()).toMatchObject(NOTHING);
  });

  it('waits while the store does not give it, and comes when the store gives it again', async () => {
    const files = await started();
    const run = await runAt(files, 2, [BUDGET]);
    await run.changes();
    await run.done();

    const without = await runAt(files, 3, []);
    expect(await without.changes()).toMatchObject(NOTHING);
    await without.done();
    const again = await runAt(files, 4, [BUDGET]);
    expect(await again.changes()).toMatchObject({ nothingNew: false, places: ['Budget'] });
  });

  it('waits when a plan of another run named another one only', async () => {
    const files = await started();
    const run = await runAt(files, 2, [BUDGET]);
    await run.changes();
    await run.done();
    const other = await runAt(files, 3, [GENERAL]);
    await other.changes();
    await other.plan();
    await other.done();

    const again = await runAt(files, 4, [BUDGET, GENERAL]);
    expect(await again.changes()).toMatchObject({ nothingNew: false, places: ['Budget'] });
  });

  it('that an older version knew already does not come again', async () => {
    const [firstSeen, lastSeen] = ['2026-12-20T08:00:00.000Z', '2026-12-22T08:00:00.000Z'];
    const known = JSON.stringify({ places: [{ sourceKind: 'chats', source: 'Chats', place: 'Budget', firstSeen, lastSeen }] });
    const files = await started({ texts: { [`${HOME}/no-access-whole.json`]: known } });

    const run = await runAt(files, 2, [BUDGET]);
    expect(await run.changes()).toMatchObject(NOTHING);
    await run.plan();
    expect(files.written[UNTOLD]).toBeUndefined();
  });

  it('has at most thirty lines in the digest, and then a count; its name stays in one line', async () => {
    const files = await started();
    const rows = Array.from({ length: 32 }, (_, index) => placeRow('chats', 'Chats', `Chat\n${index}`));
    const run = await runAt(files, 2, rows);
    const { digest } = await run.changes();

    expect(digest).toContain('- Chats: Chat 0\n');
    expect(digest).toContain('- Chats: Chat 29\n- And 2 more.\n\nDo not');
  });

  it('is in the plan of the first run, which is a baseline, and comes no more', async () => {
    const files = newFiles();
    const first = await runAt(files, 1, [BUDGET]);
    const look = await first.changes();
    expect(look).toMatchObject({ nothingNew: false, places: ['Budget'] });
    expect(look.digest).not.toContain('refuse');
    await first.plan();
    await first.done();

    const next = await runAt(files, 2, [BUDGET]);
    expect(await next.changes()).toMatchObject(NOTHING);
  });
});

const PENDING = `${HOME}/pending-run.json`;
const LAST = `${STORE}/.last-update.json`;
// The whole run at an hour, whose update got to its end: the places that it names.
const fullRun = async (files: FilesFake, hour: number, rows: ReadonlyArray<string>): Promise<ReadonlyArray<string>> => {
  await files.writeText(LAST, JSON.stringify({ at: `2026-12-23T${String(hour).padStart(2, '0')}:00:00.000Z` }));
  const run = await runAt(files, hour, rows);
  const { places } = await run.changes();
  await run.plan();
  await run.done();
  return places;
};

describe('a full chat that a scheduled run named', () => {
  it('comes again in the next run when nobody continued that one, and then no more', async () => {
    const files = await started();
    expect(await fullRun(files, 2, [BUDGET])).toEqual(['Budget']);
    await files.writeText(PENDING, JSON.stringify({ run: `${HOME}/runs/2026-12-23T02-00-00Z` }));

    // The next scheduled run writes its own record.
    expect(await fullRun(files, 3, [BUDGET])).toEqual(['Budget']);
    await files.writeText(PENDING, JSON.stringify({ run: `${HOME}/runs/2026-12-23T03-00-00Z` }));
    expect(await fullRun(files, 4, [BUDGET])).toEqual(['Budget']);

    await files.writeText(PENDING, '');
    expect(await fullRun(files, 5, [BUDGET])).toEqual([]);
  });

  it('comes no more when the plan came after the close, and the run then closed again', async () => {
    const files = await started();
    const run = await runAt(files, 2, [BUDGET]);
    await run.changes();
    await run.done();
    await run.plan();
    await run.done();

    expect(await fullRun(files, 3, [BUDGET])).toEqual([]);
  });

  it('comes again after a run that made its plan and did not close', async () => {
    const files = await started();
    const run = await runAt(files, 2, [BUDGET]);
    await run.changes();
    await run.plan();

    expect(await fullRun(files, 3, [BUDGET])).toEqual(['Budget']);
    expect(await fullRun(files, 4, [BUDGET])).toEqual([]);
  });
});

const failedRow = (item: string, message: string): string => JSON.stringify({ ...(JSON.parse(BUDGET) as object), list: 'failed', place: null, item, message });
describe('a full chat that gave its access back', () => {
  it('is told again when it refuses again', async () => {
    const files = await started();
    expect(await fullRun(files, 2, [BUDGET, GENERAL])).toEqual(['Budget', 'General']);
    expect(await fullRun(files, 3, [GENERAL])).toEqual([]);

    expect(await fullRun(files, 4, [BUDGET, GENERAL])).toEqual(['Budget']);
  });

  it('is not told when it works again before the run', async () => {
    const files = await started();
    await files.writeText(LAST, JSON.stringify({ at: '2026-12-23T02:30:00.000Z' }));
    const run = await runAt(files, 2, [BUDGET]);

    expect(await run.changes()).toMatchObject(NOTHING);
  });

  it.each([
    ['the chat failed', [failedRow('Budget', 'its messages could not be read: TooManyRequests')]],
    ['all chats failed', [failedRow('Chats', 'failed at sync: TooManyRequests')]],
  ])('did not when %s', async (_, rows) => {
    const files = await started();
    await fullRun(files, 2, [BUDGET]);
    await fullRun(files, 3, rows);

    expect(await fullRun(files, 4, [BUDGET])).toEqual([]);
  });

  it('did not when the update stopped before its end, or when its problem file cannot be read', async () => {
    const files = await started({ failReadAt: [`${STORE}/_runs/2026-12-23T04-00-00.000Z/problems.jsonl`] });
    await fullRun(files, 2, [BUDGET]);
    const stopped = await runAt(files, 3, []);
    await stopped.changes();
    await stopped.done();
    expect(await fullRun(files, 4, [])).toEqual([]);

    expect(await fullRun(files, 5, [BUDGET])).toEqual([]);
  });

  it('did not when an update after the last full one stopped after it asked the chat', async () => {
    const files = await started();
    await files.writeText(LAST, JSON.stringify({ at: '2026-12-23T01:30:00.000Z' }));
    const run = await runAt(files, 2, [BUDGET]);

    expect(await run.changes()).toMatchObject({ places: ['Budget'] });
    await run.plan();
    await run.done();

    // This run has no update.
    const later = await runAt(files, 3, []);
    await later.changes();
    await later.done();
    expect(await fullRun(files, 4, [BUDGET])).toEqual([]);
  });
});

const known = (place: string): object => ({ sourceKind: 'chats', source: 'Chats', place, firstSeen: '2026-12-20T08:00:00.000Z', lastSeen: '2026-12-22T08:00:00.000Z' });
const collect = async (files: FilesFake): Promise<void> => {
  const deps = { files, processes: createProcessesFake({}), clock: createClockFake('2026-12-23T01:30:00.000Z', 0), logger: createLoggerFake() };
  await createCollect({ ...deps, store: STORE, workspace: WORKSPACE, marker: `${HOME}/store-sync.json`, home: HOME })([]);
};

describe('the places that an older version knew', () => {
  const KNOWN = `${HOME}/no-access-whole.json`;

  it('are named one more time, because it could count one as told that no plan named', async () => {
    const files = await started({ texts: { [KNOWN]: JSON.stringify({ places: [known('Budget'), known('Lunch')] }) } });
    await collect(files);
    expect(await fullRun(files, 2, [BUDGET])).toEqual(['Budget']);

    await collect(files);
    expect(await fullRun(files, 3, [BUDGET])).toEqual([]);
  });

  it('need no file when there is none, and a file of the untold ones stays as it is', async () => {
    const files = newFiles();
    await startUntold(files, HOME);
    expect(files.written[UNTOLD]).toBeUndefined();

    const places = { texts: { [KNOWN]: JSON.stringify({ places: [known('Budget')] }), [UNTOLD]: '' } };
    for (const seed of [places, { ...places, failReadAt: [UNTOLD] }]) {
      const other = newFiles(seed);
      await startUntold(other, HOME);
      expect(other.written[UNTOLD]).toBeUndefined();
    }
  });
});
