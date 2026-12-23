import { describe, expect, it } from 'bun:test';
import { createClockFake } from '../test-helpers/clock-fake.ts';
import type { FilesFake, FilesFakeSeed } from '../test-helpers/files-fake.ts';
import { createFilesFake } from '../test-helpers/files-fake.ts';
import { createLoggerFake } from '../test-helpers/logger-fake.ts';
import { createStoreFake } from '../test-helpers/store-fake.ts';
import { createChanges } from './changes.ts';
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
    indexes: { [INDEX]: [], [`${HOME}/state/messages-2026-12-23T${String(hour - 1).padStart(2, '0')}-00-00Z.jsonl`]: [] },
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
