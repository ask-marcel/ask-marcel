import { describe, expect, it } from 'bun:test';
import type { ChangesSummary } from './changes.ts';
import { createChanges } from './changes.ts';
import { createClockFake } from '../test-helpers/clock-fake.ts';
import { createFilesFake } from '../test-helpers/files-fake.ts';
import type { FilesFake } from '../test-helpers/files-fake.ts';
import { createLoggerFake } from '../test-helpers/logger-fake.ts';
import { createStoreFake } from '../test-helpers/store-fake.ts';
import { createDone } from './done.ts';
import { createPlan } from './plan.ts';

const [WORKSPACE, HOME, STORE] = ['work', 'work/.marcel', 'work/.marcel/store'];
const [COLLECT, STATE, INDEX, TEXT] = [`${HOME}/collect.json`, `${HOME}/state.json`, `${STORE}/Mailbox/_meta/messages.jsonl`, `${HOME}/text.json`];
const SNAPSHOT = 'state/messages-2026-12-01T06-00-00Z.jsonl';
const HOUR = (hour: number): string => `2026-12-01T${String(hour).padStart(2, '0')}:00:00.123Z`;
const LINE = '- **Not in your copy: some chats.** Teams did not give the list of all your chats. New messages of a chat that is not in the list do not come.';

// The row as `sync-chats.ts` of ask-marcel-office-sync 0.4.0 writes it.
const cutRow = (more: Readonly<Record<string, unknown>> = {}): string =>
  JSON.stringify({
    version: 1,
    source_kind: 'chats',
    source: 'Chats',
    list: 'failed',
    place: null,
    day: null,
    item: 'Chats',
    kind: 'unknown',
    message: 'Teams said that there are more chats, and gave no way to ask for them. A chat that is not in its list was not read. Each run asks again',
    message_id: null,
    url: null,
    ...more,
  });

const FOLDER = cutRow({ source_kind: 'mailbox', source: 'Mailbox', item: 'folder Projects', message: 'its new mail was not read, and the next run asks again: timeout' });

type Gate = { readonly summary: ChangesSummary; readonly digest: string };
type World = {
  readonly files: FilesFake;
  readonly update: (hour: number, rows?: ReadonlyArray<string>) => Promise<void>;
  readonly changes: (hour: number) => Promise<Gate>;
  readonly plan: (hour: number) => Promise<ReadonlyArray<string>>;
  readonly done: (hour: number) => Promise<void>;
};

// A workspace whose last run closed at 06:00. `isNew`: with no run yet.
const newWorld = (isNew = false): World => {
  const state = JSON.stringify({ cursor: HOUR(6), snapshot: SNAPSHOT });
  const files = createFilesFake({ folders: { [WORKSPACE]: [] }, texts: { [TEXT]: '{}', [INDEX]: '', ...(!isNew && { [STATE]: state }) } });
  const problemFiles: { readonly path: string; readonly modifiedAt: string }[] = [];
  const placesAt = (hour: number): Pick<Parameters<typeof createChanges>[0], 'files' | 'logger' | 'clock' | 'home' | 'workspace'> => ({
    files,
    logger: createLoggerFake(),
    clock: createClockFake(HOUR(hour), 0),
    home: HOME,
    workspace: WORKSPACE,
  });
  return {
    files,
    update: async (hour, rows = []) => {
      await files.writeText(`${STORE}/.last-update.json`, JSON.stringify({ at: HOUR(hour), last_run: HOUR(hour) }));
      if (rows.length === 0) return;
      const path = `_runs/${HOUR(hour).replaceAll(':', '-')}/problems.jsonl`;
      await files.writeText(`${STORE}/${path}`, `${rows.join('\n')}\n`);
      problemFiles.push({ path, modifiedAt: HOUR(hour) });
    },
    changes: async (hour) => {
      await files.writeText(COLLECT, JSON.stringify({ ok: true, startedAt: HOUR(hour), endedAt: HOUR(hour), sources: [], agentPlugins: [] }));
      const last = await files.readText(STATE);
      const { snapshot } = JSON.parse(last.ok ? last.value : '{}') as { readonly snapshot?: string };
      const store = createStoreFake({ indexes: { [INDEX]: [], [`${HOME}/${snapshot ?? SNAPSHOT}`]: [] }, files: problemFiles });
      const made = await createChanges({ ...placesAt(hour), store, storeFolder: STORE, plugins: [], accounted: [], marker: `${HOME}/store-sync.json` })(COLLECT);
      if (!made.ok) throw new Error(made.error.message);
      return { summary: made.value, digest: files.written[made.value.digestFile] ?? '' };
    },
    plan: async (hour) => {
      const plan = createPlan({ ...placesAt(hour), reader: createStoreFake({ indexes: {} }), store: STORE, version: '0.1.0', computerZone: 'UTC' });
      const made = await plan(COLLECT, TEXT);
      if (!made.ok) throw new Error(made.error.message);
      return (files.written[made.value.file] ?? '').split('\n').filter((line) => line.startsWith('- **Not '));
    },
    done: async (hour) => {
      const { files: disk, logger } = placesAt(hour);
      expect(await createDone({ files: disk, logger, home: HOME, workspace: WORKSPACE, storeFolder: STORE, plugins: [], agentPlugins: [] })(COLLECT)).toMatchObject({ ok: true });
    },
  };
};

// What a run tells of the cut list: that there is something new, its digest and its plan.
const toldBy = async ({ changes, plan }: World, hour: number): Promise<ReadonlyArray<unknown>> => {
  const { summary, digest } = await changes(hour);
  return [summary.nothingNew, digest.includes('- Teams did not give the list of all your chats.'), await plan(hour)];
};
const [TOLD, SILENT] = [
  [false, true, [LINE]],
  [true, false, []],
];

describe('a list of chats that Teams cuts short', () => {
  it('is told one time, with nothing else new', async () => {
    const world = newWorld();
    await world.update(7, [cutRow()]);
    expect(await toldBy(world, 7)).toEqual(TOLD);
    await world.done(7);

    await world.update(8);

    expect(await toldBy(world, 8)).toEqual(SILENT);
  });

  it('has its own section in the digest, which asks for the plan', async () => {
    const world = newWorld();
    await world.update(7, [cutRow()]);

    const { digest } = await world.changes(7);

    expect(digest).toContain(
      '\n\n## Tell the owner: some chats are not in the copy\n\n- Teams did not give the list of all your chats. New messages of a chat that is not in the list do not come.\n\nDo not stop this run as one with nothing new: make the plan.\n\n'
    );
  });

  it('is still told when the run that saw it stopped before its plan, or before its close', async () => {
    const world = newWorld();
    await world.update(7, [cutRow()]);
    await world.changes(7);
    await world.update(8);
    expect(await toldBy(world, 8)).toEqual(TOLD);

    await world.update(9);

    expect(await toldBy(world, 9)).toEqual(TOLD);
  });

  it('is told when a second update ran before the run looked', async () => {
    const world = newWorld();
    await world.update(7, [cutRow()]);
    await world.update(8);

    expect(await toldBy(world, 8)).toEqual(TOLD);
  });

  it.each([
    ['first', [cutRow()], [FOLDER]],
    ['second', [FOLDER], [cutRow()]],
  ])('is told when two updates had problems before the run looked, and only the %s names the list', async (_, first, second) => {
    const world = newWorld();
    await world.update(7, first);
    await world.update(8, second);

    const [isNothingNew, isInDigest, lines] = await toldBy(world, 8);

    expect([isNothingNew, isInDigest, lines]).toEqual([false, true, expect.arrayContaining([LINE])]);
  });

  it('is told in the first run of all', async () => {
    const world = newWorld(true);
    await world.update(7, [cutRow()]);
    await world.changes(8);

    expect(await world.plan(8)).toEqual([LINE]);
  });

  it('is told again after a scheduled run that the owner did not continue', async () => {
    const world = newWorld();
    await world.update(7, [cutRow()]);
    await toldBy(world, 7);
    await world.done(7);
    await world.files.writeText(`${HOME}/pending-run.json`, JSON.stringify({ run: `${HOME}/runs/2026-12-01T07-00-00Z` }));

    expect(await toldBy(world, 8)).toEqual(TOLD);
    await world.done(8);
    expect(await toldBy(world, 9)).toEqual(SILENT);
  });

  it('is told again when a later update names it again', async () => {
    const world = newWorld();
    await world.update(7, [cutRow()]);
    await toldBy(world, 7);
    await world.done(7);

    await world.update(8, [cutRow()]);

    expect(await toldBy(world, 8)).toEqual(TOLD);
  });

  it('leaves no file of its own in a workspace that has no such list', async () => {
    const world = newWorld();
    await world.changes(7);
    await world.plan(7);
    await world.done(7);

    expect(Object.keys(world.files.written)).not.toContain(`${HOME}/cut-chats.json`);
  });

  it.each([
    ['another version', { version: 2 }],
    ['another source', { source_kind: 'team' }],
    ['another list', { list: 'given-up' }],
    ['no cause', { message: null }],
    ['a chat with these words later in its cause', { message: 'timeout: Teams said that there are more chats' }],
  ])('is not taken from a row with %s', async (_, more) => {
    const world = newWorld();
    await world.update(7, [cutRow(more)]);

    expect(await toldBy(world, 7)).toEqual(SILENT);
  });
});
