import { describe, expect, it } from 'bun:test';
import { createClockFake } from '../test-helpers/clock-fake.ts';
import type { FilesFake } from '../test-helpers/files-fake.ts';
import { createFilesFake } from '../test-helpers/files-fake.ts';
import { createLoggerFake } from '../test-helpers/logger-fake.ts';
import { createProcessesFake } from '../test-helpers/processes-fake.ts';
import { createStoreFake } from '../test-helpers/store-fake.ts';
import { createCollect } from './collect.ts';
import { createPlan } from './plan.ts';
import { createStorePrune } from './store-prune.ts';

// A clean-up of the copy moves an old note that somebody changed to `_archive/kept/`. The owner looks for his words at the old place,
// and only the plan can tell him.
const [WORKSPACE, HOME, STORE] = ['work', 'work/.marcel', 'work/.marcel/store'];
const [COLLECT, TEXT, LAST, KEPT] = [`${HOME}/collect.json`, `${HOME}/plan-text.json`, `${STORE}/.last-update.json`, `${HOME}/kept-notes.json`];
const [DAY_8, DAY_9] = ['2026-12-08T08:00:00.000Z', '2026-12-09T08:00:00.000Z'];
const [ONE, TWO] = [
  { count: 1, folders: ['_archive/kept'] },
  { count: 2, folders: ['_archive/kept', '_archive/kept-2'] },
];
const LIMIT = { [`${HOME}/store-prune.json`]: JSON.stringify({ days: 30, keepFolders: [] }) };

const recordOf = (lastRun: string, kept?: unknown): string => JSON.stringify({ at: lastRun, last_run: lastRun, kept_notes: kept });
const newDisk = (texts: Readonly<Record<string, string>> = {}): FilesFake =>
  createFilesFake({ folders: { [WORKSPACE]: [] }, entries: { [STORE]: [{ name: 'Mailbox', isFolder: true, modifiedAt: DAY_8 }] }, texts: { [TEXT]: '{}', ...texts } });
const PLACES = { store: STORE, workspace: WORKSPACE, marker: `${HOME}/store-sync.json`, home: HOME };

// The sync tool. `left`: what its prune leaves in the file. `exitCode`: how that prune ends.
type Tool = { readonly left?: string; readonly exitCode?: number };
const depsAt = (files: FilesFake, at: string, { left, exitCode = 0 }: Tool): Parameters<typeof createStorePrune>[0] => {
  const processes = createProcessesFake();
  const run: typeof processes.run = async (command, options) => {
    if (!command.includes('prune')) return processes.run(command, options);
    if (left !== undefined) await files.writeText(LAST, left);
    return { ok: true, value: { exitCode, output: 'stopped' } };
  };
  return { files, processes: { ...processes, run }, clock: createClockFake(at, 0), logger: createLoggerFake(), ...PLACES };
};
const collectAt = async (files: FilesFake, at: string, tool: Tool = {}): Promise<unknown> => createCollect(depsAt(files, at, tool))([]);

const linesAt = async (files: FilesFake, at: string): Promise<ReadonlyArray<string>> => {
  await files.writeText(COLLECT, JSON.stringify({ ok: true, startedAt: at, endedAt: at, sources: [], agentPlugins: [] }));
  const places = { workspace: WORKSPACE, home: HOME, store: STORE, version: '0.1.0', computerZone: 'Europe/Paris' };
  const made = await createPlan({ files, reader: createStoreFake({ indexes: {} }), clock: createClockFake(at, 0), logger: createLoggerFake(), ...places })(COLLECT, TEXT);
  if (!made.ok) throw new Error(made.error.message);
  return (files.written[made.value.file] ?? '').split('\n').filter((line) => line.startsWith('- **Old files'));
};
const lineOf = (count: number, ...folders: ReadonlyArray<string>): string =>
  `- **Old files that the clean-up of your copy did not delete: ${count}** in the last 7 days, because somebody changed them, for example with own words. ` +
  `They are in ${folders.map((folder) => ['`', STORE, '/', folder, '`'].join('')).join(', ')} now. No clean-up looks there, so delete what you do not need.`;
const FIRST = lineOf(1, '_archive/kept');

describe('an old note that the clean-up of the copy did not delete', () => {
  it.each([0, 1])('has a line in the plan of the same run, with the count and the folder, when the clean-up ends with %d', async (exitCode) => {
    const files = newDisk(LIMIT);
    await collectAt(files, DAY_8, { left: recordOf(DAY_8, ONE), exitCode });

    expect(await linesAt(files, DAY_8)).toEqual([FIRST]);
  });

  it('keeps its line for 7 days after its own run, however often the field is read again', async () => {
    const files = newDisk({ [LAST]: recordOf(DAY_9, { ...ONE, run: DAY_8 }) });
    await collectAt(files, DAY_9);
    await collectAt(files, '2026-12-10T08:00:00.000Z');

    expect(await linesAt(files, '2026-12-15T07:59:59.000Z')).toEqual([FIRST]);
    await collectAt(files, '2026-12-15T08:00:00.000Z');
    expect(await linesAt(files, '2026-12-15T08:00:00.000Z')).toEqual([]);
  });

  it('goes together with the ones of another clean-up, and each folder is named one time', async () => {
    const files = newDisk({ ...LIMIT, [LAST]: recordOf(DAY_8, { ...ONE, run: DAY_8 }) });
    await collectAt(files, DAY_9, { left: recordOf(DAY_9, { ...TWO, run: DAY_9 }) });

    expect(await linesAt(files, DAY_9)).toEqual([lineOf(3, '_archive/kept', '_archive/kept-2')]);
  });

  it.each([0, 1])('of the first clean-up, which the owner asked for, is not lost when it ends with %d', async (exitCode) => {
    const files = newDisk();
    await createStorePrune(depsAt(files, DAY_8, { left: recordOf(DAY_8, ONE), exitCode }))({ mode: 'apply', days: 30, keepFolders: [] });

    expect(await linesAt(files, DAY_8)).toEqual([FIRST]);
  });

  it('does not come from a dry run, which moves nothing', async () => {
    const files = newDisk({ [LAST]: recordOf(DAY_8, ONE) });
    await createStorePrune(depsAt(files, DAY_8, {}))({ mode: 'dry-run', days: 30, keepFolders: [] });

    expect(files.written[KEPT]).toBeUndefined();
  });

  it('is kept in a file of its own in the work folder, so a later start of the program finds it', async () => {
    const files = newDisk({ [LAST]: recordOf(DAY_8, ONE) });
    await collectAt(files, DAY_8);

    expect(JSON.parse(files.written[KEPT] ?? '{}')).toEqual({ runs: [{ at: DAY_8, ...ONE }] });
  });

  it('stands beside the line on the copies, and neither counts the other', async () => {
    const files = newDisk({ [LAST]: JSON.stringify({ last_run: DAY_8, changed_notes: { count: 4, folders: ['_archive/2026-12-08'] }, kept_notes: ONE }) });
    await collectAt(files, DAY_8);

    expect(await linesAt(files, DAY_8)).toEqual([FIRST]);
    expect(JSON.parse(files.written[`${HOME}/changed-notes.json`] ?? '{}')).toMatchObject({ runs: [{ count: 4 }] });
  });

  it('has no line with an older sync tool, or with a value of another form', async () => {
    const wrong = [undefined, null, 3, { count: 0, folders: ONE.folders }, { count: 1 }, { count: 1, folders: ['../x'] }, { ...ONE, run: 'soon' }];
    for (const kept of wrong) {
      const files = newDisk({ [LAST]: recordOf(DAY_8, kept) });
      await collectAt(files, DAY_8);
      expect([kept, files.written[KEPT]]).toEqual([kept, undefined]);
      expect(await linesAt(files, DAY_8)).toEqual([]);
    }
  });
});
