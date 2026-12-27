import { describe, expect, it } from 'bun:test';
import { createClockFake } from '../test-helpers/clock-fake.ts';
import type { FilesFake, FilesFakeSeed } from '../test-helpers/files-fake.ts';
import { createFilesFake } from '../test-helpers/files-fake.ts';
import { createLoggerFake } from '../test-helpers/logger-fake.ts';
import { createProcessesFake } from '../test-helpers/processes-fake.ts';
import { createStoreFake } from '../test-helpers/store-fake.ts';
import { createCollect } from './collect.ts';
import { createPlan } from './plan.ts';

// The sync tool writes a note again when something changes at Microsoft. When the note is not as its last run left it, somebody may
// have written there, so a copy goes to `_archive/` first. The owner looks for his words in the note, and only the plan can tell him.
const [WORKSPACE, HOME, STORE] = ['work', 'work/.marcel', 'work/.marcel/store'];
const [COLLECT, TEXT, LAST, KEPT] = [`${HOME}/collect.json`, `${HOME}/plan-text.json`, `${STORE}/.last-update.json`, `${HOME}/changed-notes.json`];
const [ONE, TWO] = [
  { count: 1, folders: ['_archive/2026-12-08'] },
  { count: 2, folders: ['_archive/2026-12-09', '_archive/2026-12-09-2'] },
];
const [DAY_8, DAY_9] = ['2026-12-08T08:00:00.000Z', '2026-12-09T08:00:00.000Z'];

const lastRunOf = (at: string, changed?: unknown): string => JSON.stringify({ at, last_run: at, changed_notes: changed });
const newDisk = (seed: FilesFakeSeed = {}): FilesFake =>
  createFilesFake({
    folders: { [WORKSPACE]: [] },
    entries: { [STORE]: [{ name: 'Mailbox', isFolder: true, modifiedAt: DAY_8 }] },
    ...seed,
    texts: { [TEXT]: '{}', ...seed.texts },
  });

// One collect at `at`. `left`: what each run of the sync tool leaves in its file, in order. Undefined: it wrote nothing.
const collectAt = async (files: FilesFake, at: string, ...left: ReadonlyArray<string | undefined>): Promise<void> => {
  const processes = createProcessesFake();
  const texts = [...left];
  const run: typeof processes.run = async (command, options) => {
    const text = texts.shift();
    if (text !== undefined) await files.writeText(LAST, text);
    return processes.run(command, options);
  };
  const places = { store: STORE, workspace: WORKSPACE, marker: `${HOME}/store-sync.json`, home: HOME };
  await createCollect({ files, processes: { ...processes, run }, clock: createClockFake(at, 0), logger: createLoggerFake(), ...places })([]);
};

const linesAt = async (files: FilesFake, at: string): Promise<ReadonlyArray<string>> => {
  await files.writeText(COLLECT, JSON.stringify({ ok: true, startedAt: at, endedAt: at, sources: [], agentPlugins: [] }));
  const places = { workspace: WORKSPACE, home: HOME, store: STORE, version: '0.1.0', computerZone: 'Europe/Paris' };
  const plan = createPlan({ files, reader: createStoreFake({ indexes: {} }), clock: createClockFake(at, 0), logger: createLoggerFake(), ...places });
  const made = await plan(COLLECT, TEXT);
  if (!made.ok) throw new Error(made.error.message);
  return (files.written[made.value.file] ?? '').split('\n').filter((line) => line.startsWith('- **Copies of notes'));
};

const AGAIN = 'in the last 7 days. The update had to write them again, and a copy of each, as it was, is in';
const FIRST = `- **Copies of notes that somebody may have changed: 1 note** ${AGAIN} \`${STORE}/_archive/2026-12-08\`.`;

describe('a note that somebody may have changed, and that the update had to write again', () => {
  it('has a line in the plan, with the count and the folder of its copy', async () => {
    const files = newDisk();
    await collectAt(files, DAY_8, lastRunOf(DAY_8, ONE));

    expect(await linesAt(files, DAY_8)).toEqual([FIRST]);
  });

  it('has its line also when the name of the folder starts with a dot', async () => {
    const files = newDisk();
    await collectAt(files, DAY_8, lastRunOf(DAY_8, { count: 1, folders: ['_archive/.2026-12-08'] }));

    expect(await linesAt(files, DAY_8)).toEqual([FIRST.replace('2026-12-08', '.2026-12-08')]);
  });

  it('keeps its line for 7 days, also when a later run had none: a scheduled run can have no reader', async () => {
    const files = newDisk();
    await collectAt(files, DAY_8, lastRunOf(DAY_8, ONE));
    await collectAt(files, DAY_9, lastRunOf(DAY_9));

    expect(await linesAt(files, DAY_9)).toEqual([FIRST]);
    expect(await linesAt(files, '2026-12-15T07:59:59.000Z')).toEqual([FIRST]);
    expect(await linesAt(files, DAY_8.replace('08T', '15T'))).toEqual([]);
  });

  it('goes together with the ones of other runs, and the sum is a limit, because one note can count two times', async () => {
    const files = newDisk();
    await collectAt(files, DAY_8, lastRunOf(DAY_8, ONE));
    await collectAt(files, DAY_9, lastRunOf(DAY_9, TWO));

    expect(await linesAt(files, DAY_9)).toEqual([
      `- **Copies of notes that somebody may have changed: up to 3 notes** ${AGAIN} \`${STORE}/_archive/2026-12-08\`, \`${STORE}/_archive/2026-12-09\`, \`${STORE}/_archive/2026-12-09-2\`.`,
    ]);
  });

  it('counts one time, also when a collect without an update reads the same file again', async () => {
    const files = newDisk();
    await collectAt(files, DAY_8, lastRunOf(DAY_8, ONE));
    await collectAt(files, DAY_9);

    expect(await linesAt(files, DAY_9)).toEqual([FIRST]);
  });

  it('is not lost when a set-up wrote it, and the update of the next collect writes the file again', async () => {
    const files = newDisk({ texts: { [LAST]: lastRunOf(DAY_8, ONE) } });
    await collectAt(files, DAY_9, lastRunOf(DAY_9));

    expect(await linesAt(files, DAY_9)).toEqual([FIRST]);
  });

  it('is not lost when a second run in the same collect asks for a source that is missing', async () => {
    const first = JSON.stringify({ waiting: [['--team', 'Sales']], settled: DAY_8 });
    const files = newDisk({ texts: { [`${HOME}/first-copy.json`]: first } });
    await collectAt(files, DAY_8, lastRunOf(DAY_8, ONE), lastRunOf('2026-12-08T08:01:00.000Z', TWO));

    expect(JSON.parse(files.written[KEPT] ?? '{}')).toMatchObject({ runs: [ONE, TWO] });
  });
});

describe('no line in the plan', () => {
  it('with an older sync tool, with no such note, or with a value of another form', async () => {
    const wrong = [undefined, null, 3, { count: 0, folders: ONE.folders }, { count: 1.5, folders: ONE.folders }, { count: '1', folders: ONE.folders }, { count: 1 }];
    const outside = [
      { count: 1, folders: [] },
      { count: 1, folders: ['../x', '_archive/a`b', '_archive/../../x', 7] },
    ];
    for (const changed of [...wrong, ...outside]) {
      const files = newDisk();
      await collectAt(files, DAY_8, lastRunOf(DAY_8, changed));
      expect([changed, files.written[KEPT]]).toEqual([changed, undefined]);
    }
    const noTime = newDisk();
    await collectAt(noTime, DAY_8, JSON.stringify({ last_run: 'soon', changed_notes: ONE }));
    expect(noTime.written[KEPT]).toBeUndefined();
  });

  it('for a folder that is not below the archive', async () => {
    const files = newDisk();
    await collectAt(files, DAY_8, lastRunOf(DAY_8, { count: 1, folders: ['_archive/.', '_archive/..'] }));

    expect(files.written[KEPT]).toBeUndefined();
  });

  it('for a folder that only has the archive in the middle of its path', async () => {
    const files = newDisk();
    await collectAt(files, DAY_8, lastRunOf(DAY_8, { count: 1, folders: ['../_archive/2026-12-08', 'Mailbox/_archive/2026-12-08'] }));

    expect(files.written[KEPT]).toBeUndefined();
  });

  it('for a run that is older than 7 days, and with a damaged list', async () => {
    const files = newDisk({ texts: { [LAST]: lastRunOf('2026-11-20T08:00:00.000Z', ONE), [KEPT]: '{"runs":7}' } });
    await collectAt(files, DAY_8);

    expect(await linesAt(files, DAY_8)).toEqual([]);
  });
});
