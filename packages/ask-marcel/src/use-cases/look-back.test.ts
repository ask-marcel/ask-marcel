import { describe, expect, it } from 'bun:test';
import { createClockFake } from '../test-helpers/clock-fake.ts';
import type { FilesFake, FilesFakeSeed } from '../test-helpers/files-fake.ts';
import { createFilesFake } from '../test-helpers/files-fake.ts';
import { createLoggerFake } from '../test-helpers/logger-fake.ts';
import { createStoreFake } from '../test-helpers/store-fake.ts';
import { createChanges } from './changes.ts';
import { createDone } from './done.ts';
import { closeLookBack, lookBackNews } from './look-back.ts';
import { createPlan } from './plan.ts';

// The open work was damaged at 06:30, and items were lost. The last run closed at 06:00.
const [HOME, STORE] = ['work/.marcel', 'work/.marcel/store'];
const [COLLECT, MARK, STATE, TEXT, INDEX] = [`${HOME}/collect.json`, `${HOME}/look-back.json`, `${HOME}/state.json`, `${HOME}/text.json`, `${STORE}/Mailbox/_meta/messages.jsonl`];
const HOUR = (hour: number): string => `2026-12-01T${String(hour).padStart(2, '0')}:00:00.000Z`;
const MARK_TEXT = JSON.stringify({ at: '2026-12-01T06:30:00.000Z', kept: `${HOME}/items-damaged-a.json` });
const SECTION = `# Changes since ${HOUR(6)}\n\n## Look at the last 14 days of mail again\n\nThe file with the open work was damaged, and items were lost. The damaged file: ${HOME}/items-damaged-a.json. `;

// The fake keeps a file that was removed. Here it is gone, as on a disk.
const filesOf = (seed: FilesFakeSeed): FilesFake => {
  const files = createFilesFake(seed);
  const readText: FilesFake['readText'] = async (path) =>
    files.removed.includes(path) ? { ok: false, error: { kind: 'not-found', path, message: 'removed' } } : files.readText(path);
  return { ...files, readText };
};
const world = (): FilesFake =>
  filesOf({
    folders: { work: [] },
    texts: { [TEXT]: '{}', [INDEX]: '', [MARK]: MARK_TEXT, [STATE]: JSON.stringify({ cursor: HOUR(6), snapshot: 'state/messages-2026-12-01T06-00-00Z.jsonl' }) },
  });
type Places = Pick<Parameters<typeof createChanges>[0], 'files' | 'logger' | 'clock' | 'home' | 'workspace'>;
const placesOf = (files: FilesFake, hour: number): Places => ({ files, logger: createLoggerFake(), clock: createClockFake(HOUR(hour), 0), home: HOME, workspace: 'work' });
const isMarked = async (files: FilesFake): Promise<boolean> => {
  const mark = await files.readText(MARK);
  return mark.ok;
};

const changesAt = async (files: FilesFake, hour: number): Promise<{ readonly nothingNew: boolean; readonly digest: string }> => {
  await files.writeText(COLLECT, JSON.stringify({ ok: true, startedAt: HOUR(hour), endedAt: HOUR(hour), sources: [], agentPlugins: [] }));
  const state = await files.readText(STATE);
  const { snapshot } = JSON.parse(state.ok ? state.value : '{}') as { readonly snapshot: string };
  const store = createStoreFake({ indexes: { [INDEX]: [], [`${HOME}/${snapshot}`]: [] }, files: [] });
  const made = await createChanges({ ...placesOf(files, hour), store, storeFolder: STORE, plugins: [], accounted: [], marker: `${HOME}/store-sync.json` })(COLLECT);
  if (!made.ok) throw new Error(made.error.message);
  return { nothingNew: made.value.nothingNew, digest: files.written[made.value.digestFile] ?? '' };
};
const planAt = async (files: FilesFake, hour: number): Promise<void> => {
  const plan = createPlan({ ...placesOf(files, hour), reader: createStoreFake({ indexes: {} }), store: STORE, version: '0.1.0', computerZone: 'UTC' });
  expect(await plan(COLLECT, TEXT)).toMatchObject({ ok: true });
};
const doneAt = async (files: FilesFake, hour: number, noPlan?: string): Promise<void> => {
  const done = createDone({ ...placesOf(files, hour), storeFolder: STORE, plugins: [], agentPlugins: [] });
  expect(await done(COLLECT, { pluginsFile: null, noReceipt: null, ...(noPlan !== undefined && { noPlan }) })).toMatchObject({ ok: true });
};

describe('the look at the last 14 days of mail after a loss', () => {
  it('is asked for by each run until one made its plan, also with nothing new, and the cursor goes on', async () => {
    const files = world();
    const first = await changesAt(files, 7);
    expect(first.nothingNew).toBe(false);
    expect(first.digest).toStartWith(SECTION);
    expect(first.digest).toContain('Nothing new.');
    expect(first.digest).toContain('`references/start-check.md`, "The look at the last 14 days"');

    await doneAt(files, 7, 'the owner wants none');
    expect(await isMarked(files)).toBe(true);
    expect(await changesAt(files, 8)).toMatchObject({ nothingNew: false });

    await planAt(files, 8);
    await doneAt(files, 8);
    expect(await isMarked(files)).toBe(false);
    const last = await changesAt(files, 9);
    expect([last.nothingNew, last.digest.includes('14 days')]).toEqual([true, false]);
  });
});

const closeWith = async (mark: string, startedAt: string): Promise<boolean> => {
  const files = filesOf({ texts: { [MARK]: mark, 'run/plan-made.json': '{}' } });
  await closeLookBack(files, HOME, { startedAt, folder: 'run' });
  return isMarked(files);
};

describe('the mark of the look', () => {
  it('stays after a run that began before the loss', async () => {
    expect(await closeWith(MARK_TEXT, HOUR(6))).toBe(true);
    expect(await closeWith(MARK_TEXT, '2026-12-01T06:30:00.000Z')).toBe(false);
  });

  it('stays after a run whose plan stopped half-way: it has its moves, and not the mark of the plan', async () => {
    const files = filesOf({ texts: { [MARK]: MARK_TEXT, 'run/moves.json': '{}' } });
    await closeLookBack(files, HOME, { startedAt: HOUR(7), folder: 'run' });

    expect(await isMarked(files)).toBe(true);
  });

  it('counts also when it cannot be read, and goes with the next plan', async () => {
    const closed = { ...createFilesFake(), readText: async (path: string) => ({ ok: false, error: { kind: 'read-failed', path, message: 'x' } }) as const };
    const broken = createFilesFake({ texts: { [MARK]: '{"at":1,"kept":2}' } });

    for (const files of [closed, broken]) {
      const news = await lookBackNews(files, HOME);
      expect(news.isTold).toBe(true);
      expect(news.inDigest('# Changes\n\nNothing new.\n')).toStartWith(
        '# Changes\n\n## Look at the last 14 days of mail again\n\nThe file with the open work was damaged, and items were lost. The damaged file: its name starts with `items-damaged`. '
      );
      expect(news.inDigest('# Changes\n\nNothing new.\n')).toEndWith('\n\nNothing new.\n');
    }
    expect(await closeWith('{"at":1,"kept":2}', HOUR(6))).toBe(false);
  });

  it('is not there in a work folder with no loss', async () => {
    const news = await lookBackNews(createFilesFake(), HOME);

    expect([news.isTold, news.inDigest('x')]).toEqual([false, 'x']);
  });
});
