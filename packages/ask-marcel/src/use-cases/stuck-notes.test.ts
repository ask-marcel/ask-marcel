import { describe, expect, it } from 'bun:test';
import { createClockFake } from '../test-helpers/clock-fake.ts';
import { createFilesFake } from '../test-helpers/files-fake.ts';
import type { FilesFakeSeed } from '../test-helpers/files-fake.ts';
import { createLoggerFake } from '../test-helpers/logger-fake.ts';
import { createStoreFake } from '../test-helpers/store-fake.ts';
import { createPlan } from './plan.ts';

// The disk can refuse to write one note of the copy: a program holds it, or the disk is full. The update goes on and tries again.
// When it fails in more than one run, the note stays old, and only the owner can help. So the plan says it.
const [WORKSPACE, HOME, STORE] = ['work', 'work/.marcel', 'work/.marcel/store'];
const [COLLECT, TEXT, RUNS] = [`${HOME}/collect.json`, `${HOME}/plan-text.json`, `${STORE}/_runs`];
const [FIRST, SECOND, NOW] = ['2026-12-08T08:00:00.123Z', '2026-12-09T08:00:00.123Z', '2026-12-09T08:05:00.000Z'];

const HELD = 'write-failed: EBUSY: resource busy or locked. The file is probably open in another program: close it, and a later run brings the new version';
const FULL = 'write-failed: ENOSPC: no space left on device';

const rowOf = (item: string, message = HELD, more: Readonly<Record<string, unknown>> = {}): string =>
  JSON.stringify({ version: 1, source_kind: 'site', source: 'Fabrikam', list: 'failed', place: null, day: null, item, message, ...more });

const stampOf = (at: string): string => at.replaceAll(':', '-');

type Runs = Readonly<Record<string, ReadonlyArray<string>>>;

// The lines of the plan on such notes. `runs`: the rows of the problem file of each run, by its start. The last full update started at `at`.
const linesOf = async (runs: Runs, seed: FilesFakeSeed = {}, at = SECOND, read: string[] = []): Promise<ReadonlyArray<string>> => {
  const problems = Object.entries(runs).map(([start, rows]) => [`${RUNS}/${stampOf(start)}/problems.jsonl`, `${rows.join('\n')}\n`]);
  const entries = { [RUNS]: Object.keys(runs).map((start) => ({ name: stampOf(start), isFolder: true, modifiedAt: start })) };
  const collected = JSON.stringify({ ok: true, startedAt: NOW, endedAt: NOW, sources: [], agentPlugins: [] });
  const texts = { [COLLECT]: collected, [TEXT]: '{}', [`${STORE}/.last-update.json`]: JSON.stringify({ at, last_run: at }), ...Object.fromEntries(problems) };
  const disk = createFilesFake({ folders: { [WORKSPACE]: [] }, entries, ...seed, texts });
  const readText: typeof disk.readText = async (path) => {
    read.push(path);
    return disk.readText(path);
  };
  const files = { ...disk, readText };
  const places = { workspace: WORKSPACE, home: HOME, store: STORE, version: '0.1.0', computerZone: 'Europe/Paris' };
  const plan = createPlan({ files, reader: createStoreFake({ indexes: {} }), clock: createClockFake(NOW, 0), logger: createLoggerFake(), ...places });
  const made = await plan(COLLECT, TEXT);
  if (!made.ok) throw new Error(made.error.message);
  return (disk.written[made.value.file] ?? '').split('\n').filter((line) => line.startsWith('- **Not written'));
};

const both = async (rows: ReadonlyArray<string>, before = rows): Promise<ReadonlyArray<string>> => linesOf({ [FIRST]: before, [SECOND]: rows });
const TRIED = 'Ask Marcel tried in more than one run.';
const CLOSE = 'Reason: another program holds them, or you have no right to write there. Close the programs that use your copy. Ask Marcel tries again by itself.';
const NO_SPACE = 'Reason: your disk is full. Make some space. Ask Marcel tries again by itself.';
const HELP = 'Reason: Ask Marcel could not write to your disk. If this line stays for some days, ask for help.';

describe('a note of the copy that the disk refuses in more than one run', () => {
  it('gives one line in the plan, with the count, the names and what the owner can do', async () => {
    expect(await both([rowOf('Budget.docx')])).toEqual([`- **Not written to your copy: 1 note** (Budget.docx). ${TRIED} ${CLOSE}`]);
    expect(await both([rowOf('Budget.docx'), rowOf('Offer.docx'), rowOf('Plan.xlsx')])).toEqual([
      `- **Not written to your copy: 3 notes** (Budget.docx, Offer.docx, Plan.xlsx). ${TRIED} ${CLOSE}`,
    ]);
    expect(await both(['A.docx', 'B.docx', 'C.docx', 'D.docx', 'E.docx'].map((name) => rowOf(name)))).toEqual([
      `- **Not written to your copy: 5 notes** (A.docx, B.docx, C.docx and 2 more). ${TRIED} ${CLOSE}`,
    ]);
  });

  it('gives no line for a note that failed one time, that works again, or that has another place', async () => {
    expect(await linesOf({ [SECOND]: [rowOf('Budget.docx')] })).toEqual([]);
    expect(await linesOf({ [FIRST]: [rowOf('Budget.docx')] })).toEqual([]);
    expect(await both([rowOf('Budget.docx')], [rowOf('Offer.docx')])).toEqual([]);
    expect(await both([rowOf('Budget.docx', HELD, { place: 'a.md' })], [rowOf('Budget.docx', HELD, { place: 'b.md' })])).toEqual([]);
    expect(await both([rowOf('Budget.docx', HELD, { source: 'Contoso' })])).toHaveLength(1);
    expect(await both([rowOf('Budget.docx', HELD, { source: 'Contoso' })], [rowOf('Budget.docx')])).toEqual([]);
  });

  it('finds the earlier run behind one that had another problem, and counts no run that came after the update', async () => {
    const between = '2026-12-08T09:00:00.123Z';
    expect(await linesOf({ [FIRST]: [rowOf('Budget.docx')], [between]: [rowOf('Offer.docx')], [SECOND]: [rowOf('Budget.docx')] })).toHaveLength(1);
    expect(await linesOf({ [FIRST]: [rowOf('Budget.docx')], [SECOND]: [rowOf('Budget.docx')] }, {}, FIRST)).toEqual([]);
  });

  it('gives the reason: a full disk before all others, and the way to get help when nothing else is known', async () => {
    expect(await both([rowOf('A.docx', FULL)])).toEqual([`- **Not written to your copy: 1 note** (A.docx). ${TRIED} ${NO_SPACE}`]);
    expect(await both([rowOf('A.docx'), rowOf('B.docx', FULL)])).toEqual([`- **Not written to your copy: 2 notes** (A.docx, B.docx). ${TRIED} ${NO_SPACE}`]);
    expect(await both([rowOf('A.docx', 'write-failed: EIO: i/o error')])).toEqual([`- **Not written to your copy: 1 note** (A.docx). ${TRIED} ${HELP}`]);
    // A path that is too long gives the same code as a held file, and closing a program does not help.
    expect(await both([rowOf('A.docx', 'write-failed: EPERM: not permitted (the path has 270 signs)')])).toEqual([
      `- **Not written to your copy: 1 note** (A.docx). ${TRIED} ${HELP}`,
    ]);
    expect(await both([rowOf('A.docx', 'its pictures: write-failed: EACCES: no')])).toEqual([`- **Not written to your copy: 1 note** (A.docx). ${TRIED} ${CLOSE}`]);
  });

  it('gives no line for what Microsoft did not give, for the pages of the copy, and for a source that failed as a whole', async () => {
    expect(await both([rowOf('A.docx', 'transient: the server gave no answer')])).toEqual([]);
    expect(await both([rowOf('A.docx', HELD, { list: 'no-access' })])).toEqual([]);
    expect(await both([rowOf('A.docx', HELD, { version: 2 }), 'no json', rowOf('A.docx', HELD, { item: 7 })])).toEqual([]);
    expect(await both([rowOf('_index.md', HELD, { source_kind: 'pages' }), rowOf('Planner/Launch/_board.md'), rowOf('_sync-report.md')])).toEqual([]);
    expect(await both([rowOf('Fabrikam', `failed at saveState: ${HELD}`)])).toEqual([]);
  });

  it('takes the signs out of a name that would change the plan, and cuts a long path to its file', async () => {
    expect(await both([rowOf('Documents/2026/*Budget*.docx')])).toEqual([String.raw`- **Not written to your copy: 1 note** (\*Budget\*.docx). ${TRIED} ${CLOSE}`]);
  });

  it('counts a note one time, when two rows of one run name it', async () => {
    expect(await both([rowOf('Budget.docx'), rowOf('Budget.docx', FULL)])).toEqual([`- **Not written to your copy: 1 note** (Budget.docx). ${TRIED} ${NO_SPACE}`]);
  });

  it('keeps the line on each later day, when the sync tool gave the note up and tries one time a day', async () => {
    const days = ['2026-12-04', '2026-12-05', '2026-12-06', '2026-12-07'].map((day) => `${day}T08:00:00.123Z`);
    const [one = '', two = '', three = '', four = ''] = days;
    const givenUp = rowOf('Budget.docx', HELD, { list: 'given-up' });
    const runs = { [one]: [rowOf('Budget.docx')], [two]: [rowOf('Budget.docx')], [three]: [givenUp], [four]: [givenUp] };
    const lines = await Array.fromAsync(days, async (at) => linesOf(runs, {}, at));

    const line = `- **Not written to your copy: 1 note** (Budget.docx). ${TRIED} ${CLOSE}`;
    expect(lines).toEqual([[], [line], [line], [line]]);
    expect(await linesOf({ [four]: [givenUp] }, {}, four)).toEqual([line]);
  });

  it('counts a note that was given up and has no earlier run in the store, beside one that failed in two runs', async () => {
    const givenUp = rowOf('Budget.docx', HELD, { list: 'given-up' });

    expect(await both([givenUp, rowOf('Offer.docx')], [rowOf('Offer.docx')])).toEqual([`- **Not written to your copy: 2 notes** (Budget.docx, Offer.docx). ${TRIED} ${CLOSE}`]);
  });

  it('keeps the line in the second run of a day, which does not ask for a note that was given up', async () => {
    const [morning, later] = ['2026-12-09T06:00:00.123Z', '2026-12-09T07:00:00.123Z'];
    const givenUp = rowOf('Budget.docx', HELD, { list: 'given-up' });

    expect(await linesOf({ [morning]: [givenUp], [later]: [rowOf('Offer.docx')], [SECOND]: [] })).toEqual([
      `- **Not written to your copy: 1 note** (Budget.docx). ${TRIED} ${CLOSE}`,
    ]);
    expect(await linesOf({ [morning]: [givenUp, rowOf('Offer.docx')], [SECOND]: [rowOf('Offer.docx')] })).toEqual([
      `- **Not written to your copy: 2 notes** (Budget.docx, Offer.docx). ${TRIED} ${CLOSE}`,
    ]);
    // The day after, the sync tool asked again and had no problem.
    expect(await linesOf({ [FIRST]: [givenUp], [SECOND]: [] })).toEqual([]);
  });

  it('gives no line for a whole chat that was given up, because the plan names it already, and one for a file in it', async () => {
    const chat = { source_kind: 'chats', source: 'Chats', list: 'given-up', place: null };
    expect(await linesOf({ [SECOND]: [rowOf('Budget review', `its messages could not be read: ${HELD}`, chat)] })).toEqual([]);
    expect(await linesOf({ [SECOND]: [rowOf('Budget review', HELD, chat)] })).toHaveLength(1);
  });

  it('reads the older problem files only when the last update could not write a note: there can be hundreds', async () => {
    const [quiet, givenUp, stuck]: [string[], string[], string[]] = [[], [], []];
    await linesOf({ [FIRST]: [rowOf('A.docx')], [SECOND]: [] }, {}, SECOND, quiet);
    await linesOf({ [FIRST]: [rowOf('A.docx')], [SECOND]: [rowOf('A.docx', HELD, { list: 'given-up' })] }, {}, SECOND, givenUp);
    await linesOf({ [FIRST]: [], [SECOND]: [rowOf('A.docx')] }, {}, SECOND, stuck);

    const older = `${RUNS}/${stampOf(FIRST)}/problems.jsonl`;
    expect([quiet, givenUp, stuck].map((read) => read.includes(older))).toEqual([false, false, true]);
  });

  it('gives no line when the folder of the runs cannot be listed', async () => {
    expect(await linesOf({ [FIRST]: [rowOf('A.docx')], [SECOND]: [rowOf('A.docx')] }, { failEntriesAt: [RUNS] })).toEqual([]);
  });
});
