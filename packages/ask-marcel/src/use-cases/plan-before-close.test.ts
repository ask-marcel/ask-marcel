import { describe, expect, it } from 'bun:test';
import type { IndexedMessage } from '../domain/message-index.ts';
import type { AccountedPlugin } from '../domain/plugin-receipt.ts';
import { err } from '../domain/result.ts';
import { createClockFake } from '../test-helpers/clock-fake.ts';
import type { FilesFake } from '../test-helpers/files-fake.ts';
import { createFilesFake } from '../test-helpers/files-fake.ts';
import type { LoggerFake } from '../test-helpers/logger-fake.ts';
import { createLoggerFake } from '../test-helpers/logger-fake.ts';
import { createStoreFake } from '../test-helpers/store-fake.ts';
import { createChanges } from './changes.ts';
import type { CloseOptions, Done } from './done.ts';
import { createDone } from './done.ts';
import { createPlannedDone } from './plan-before-close.ts';
import { createPlan } from './plan.ts';
import type { FolderEntry } from './ports/files.ts';

// A run reads the changes, makes the plan and closes. The commands here are the real ones, on one disk.
const [WORK, HOME, STORE] = ['work', 'work/.marcel', 'work/.marcel/store'];
const [COLLECT, TEXT, INDEX, STATE] = [`${HOME}/collect.json`, `${HOME}/plan-text.json`, `${STORE}/Mailbox/_meta/messages.jsonl`, `${HOME}/state.json`];
const PLAN = `${WORK}/ask-marcel-plan-2026-11-30.md`;
const OLD = { cursor: '2026-12-01T07:00:00.000Z', snapshot: 'state/messages-2026-12-01T06-50-00Z.jsonl' };
const ALWAYS: AccountedPlugin = { name: 'team-goals', hash: 'aaaaaaaaaaaa', always: true };
const CLOSE: CloseOptions = { pluginsFile: null, noReceipt: null };

const messageOf = (key: string): IndexedMessage => {
  const from = { key, utc: '2026-12-01T08:30:00Z', direction: 'received' as const, from: 'Sam Lee', subject: key, folder: 'Inbox', flag: '', categories: [] };
  return { ...from, importance: 'normal', note: `Mailbox/threads/${key}.md`, to: [], position: '1/1' };
};
const stampAt = (hour: string): string => `2026-12-01T${hour}-00-00Z`;
const SUMMARY = `${HOME}/runs/${stampAt('09')}/changes-summary.json`;

type Run = { readonly files: FilesFake; readonly runs: FolderEntry[] };
const newRun = (texts: Readonly<Record<string, string>> = {}): Run => {
  const runs: FolderEntry[] = [];
  const seed = { [STATE]: JSON.stringify(OLD), [TEXT]: '{}', [INDEX]: '', ...texts };
  return { files: createFilesFake({ folders: { [WORK]: [] }, entries: { [`${HOME}/runs`]: runs }, texts: seed }), runs };
};
type Places = { readonly files: FilesFake; readonly home: string; readonly storeFolder: string; readonly workspace: string; readonly logger: LoggerFake };
const places = (files: FilesFake): Places => ({ files, home: HOME, storeFolder: STORE, workspace: WORK, logger: createLoggerFake() });
const textAt = async (files: FilesFake, path: string): Promise<string> => {
  const text = await files.readText(path);
  return text.ok ? text.value : '';
};

const collect = async ({ files }: Run, hour: string, more: object = {}): Promise<void> => {
  const times = { startedAt: `2026-12-01T${hour}:00:00.000Z`, endedAt: `2026-12-01T${hour}:05:00.000Z` };
  await files.writeText(COLLECT, JSON.stringify({ ok: true, ...times, sources: [], agentPlugins: [], ...more }));
};
const inText = (text: string): ReadonlyArray<IndexedMessage> => text.split('\n').flatMap((line) => (line === '' ? [] : [JSON.parse(line) as IndexedMessage]));
// `changes` of a run, with the mails that the store has now. `done` keeps them for the next run.
const readRun = async ({ files, runs }: Run, hour: string, keys: ReadonlyArray<string>): Promise<void> => {
  const messages = keys.map((key) => messageOf(key));
  await files.writeText(INDEX, messages.map((message) => `${JSON.stringify(message)}\n`).join(''));
  const { snapshot } = JSON.parse(await textAt(files, STATE)) as typeof OLD;
  const store = createStoreFake({ indexes: { [INDEX]: messages, [`${HOME}/${snapshot}`]: inText(await textAt(files, `${HOME}/${snapshot}`)) } });
  const deps = { ...places(files), store, clock: createClockFake(`2026-12-01T${hour}:06:00.000Z`, 0), plugins: [], accounted: [], marker: `${HOME}/store-sync.json` };
  const read = await createChanges(deps)(COLLECT);
  if (!read.ok) throw new Error(read.error.message);
  runs.push({ name: stampAt(hour), isFolder: true, modifiedAt: `2026-12-01T${hour}:06:00.000Z` });
};
const plan = async ({ files }: Run, hour = '09'): Promise<string> => {
  const at = { clock: createClockFake(`2026-12-01T${hour}:10:00.000Z`, 0), store: STORE, version: '1.2.0', computerZone: 'Europe/Paris' };
  const made = await createPlan({ ...places(files), ...at, reader: createStoreFake({ indexes: {} }) })(COLLECT, TEXT);
  if (!made.ok) throw new Error(made.error.message);
  return files.written[PLAN] ?? '';
};
const close = async ({ files }: Run, options: CloseOptions = CLOSE, plugins: ReadonlyArray<AccountedPlugin> = []): ReturnType<Done> => {
  const done = createDone({ ...places(files), plugins, agentPlugins: [] });
  return createPlannedDone({ files, home: HOME }, done)(COLLECT, options);
};
const REFUSED = { ok: false, error: { step: 'done', cause: 'no-plan' } };
const CLOSED = { ok: true, value: { moved: true } };

describe('a run that read news', () => {
  it('does not close with no plan, and changes nothing; it closes after the plan', async () => {
    const run = newRun();
    await collect(run, '09');
    await readRun(run, '09', ['<a@mail>']);
    const before = { ...run.files.written };
    const refused = await close(run);

    expect(refused).toMatchObject(REFUSED);
    expect(refused.ok ? '' : refused.error.message).toMatch(/run `plan`, then `done`\..*Only when the owner says that he wants no plan: --no-plan/);
    expect(run.files.written).toEqual(before);
    await plan(run);
    expect(await close(run)).toMatchObject(CLOSED);
  });

  it('closes with the reason of the owner, and the next plan names it one time, also after a run with nothing new', async () => {
    const run = newRun();
    await collect(run, '09');
    await readRun(run, '09', ['<a@mail>']);
    expect(await close(run, { ...CLOSE, noPlan: 'I am on holiday' })).toMatchObject(CLOSED);
    await collect(run, '10');
    await readRun(run, '10', ['<a@mail>']);
    expect(await close(run)).toMatchObject(CLOSED);

    await collect(run, '11');
    await readRun(run, '11', ['<a@mail>', '<11@mail>']);
    expect(await plan(run, '11')).toContain('closed with no plan, as you wanted: I am on holiday');
    expect(await close(run)).toMatchObject(CLOSED);
    await collect(run, '12');
    await readRun(run, '12', ['<a@mail>', '<12@mail>']);
    expect(await plan(run, '12')).not.toContain('I am on holiday');
  });
});

const secondDay = async (): Promise<Run> => {
  const run = newRun();
  await collect(run, '09');
  await readRun(run, '09', ['<a@mail>']);
  await plan(run);
  expect(await close(run)).toMatchObject(CLOSED);
  await collect(run, '10');
  await readRun(run, '10', ['<a@mail>', '<b@mail>']);
  return run;
};

describe('on the second day, after a normal close', () => {
  it('a run with news and no plan is refused, and closes with the reason of the owner', async () => {
    const run = await secondDay();
    expect(await close(run)).toMatchObject(REFUSED);
    expect(await close(run, { ...CLOSE, noPlan: 'I am on holiday' })).toMatchObject(CLOSED);
  });

  it('a plan that could not be written is no plan: it leaves no move list, so the run does not close', async () => {
    const run = await secondDay();
    const { files } = run;
    const locked: FilesFake = {
      ...files,
      writeText: async (file, text) => (file === PLAN ? err({ kind: 'write-failed', path: file, message: 'the file is open' }) : files.writeText(file, text)),
    };

    await expect(plan({ ...run, files: locked }, '10')).rejects.toThrow('the file is open');
    expect(files.removed).toContain(`${HOME}/runs/${stampAt('10')}/moves.json`);
  });
});

describe('a `plan` that stopped hard', () => {
  it('left its move list and not its mark: the run does not close', async () => {
    const run = newRun();
    await collect(run, '09');
    await readRun(run, '09', ['<a@mail>']);
    await run.files.writeText(`${HOME}/runs/${stampAt('09')}/moves.json`, '{}');

    expect(await close(run)).toMatchObject(REFUSED);
    await plan(run);
    expect(Object.keys(run.files.written)).toContain(`${HOME}/runs/${stampAt('09')}/plan-made.json`);
    expect(await close(run)).toMatchObject(CLOSED);
  });
});

describe('a `plan` that stopped hard beside another run that is open', () => {
  it('does not close, and closes after the plan', async () => {
    const run = newRun();
    await collect(run, '08');
    await readRun(run, '08', ['<a@mail>']);
    await run.files.writeText(`${HOME}/runs/${stampAt('08')}/collect.json`, await textAt(run.files, COLLECT));
    await collect(run, '09');
    await readRun(run, '09', ['<a@mail>', '<b@mail>']);
    await run.files.writeText(`${HOME}/runs/${stampAt('09')}/moves.json`, '{}');

    for (const options of [CLOSE, { ...CLOSE, noPlan: 'not today' }]) {
      expect(await close(run, options)).toMatchObject({ ok: false, error: { cause: 'not-told' } });
    }
    await plan(run);
    expect(await close(run)).toMatchObject(CLOSED);
  });
});

describe('a reason for no plan that is not true', () => {
  it.each([
    ['with a plan', ['<a@mail>'], true],
    ['with nothing new', [], false],
  ])('is not kept: a run %s', async (_why, keys, hasPlan) => {
    const run = newRun();
    await collect(run, '09');
    await readRun(run, '09', keys);
    if (hasPlan) await plan(run);
    expect(await close(run, { ...CLOSE, noPlan: 'not true' })).toMatchObject(CLOSED);

    expect(await textAt(run.files, `${HOME}/plugins-applied.json`)).not.toContain('not true');
  });
});

describe('a run that closes with no plan, as before', () => {
  it('has nothing new, also when it goes on for a plugin with `always`', async () => {
    const entry = { name: ALWAYS.name, hash: ALWAYS.hash, result: 'applied', proof: 'the goals are the same' };
    const run = newRun({ 'work/receipt.json': JSON.stringify({ plugins: [entry] }) });
    await collect(run, '09');
    await readRun(run, '09', []);

    expect(await run.files.readText(SUMMARY)).toMatchObject({ value: expect.not.stringContaining('needsPlan') });
    expect(await close(run, { ...CLOSE, pluginsFile: 'work/receipt.json' }, [ALWAYS])).toMatchObject(CLOSED);
  });

  it('began with an older version, whose summary does not ask for a plan', async () => {
    const run = newRun();
    await collect(run, '09');
    await run.files.writeText(SUMMARY, JSON.stringify({ nothingNew: false, news: 3 }));

    expect(await close(run)).toMatchObject(CLOSED);
  });

  it('read no changes', async () => {
    const run = newRun();
    await collect(run, '09');

    expect(await close(run)).toMatchObject(CLOSED);
  });

  it('is closed already: "continue Ask Marcel" brings the receipt of the same collect', async () => {
    const run = newRun();
    await collect(run, '09');
    await readRun(run, '09', ['<a@mail>']);
    await plan(run);
    expect(await close(run)).toMatchObject(CLOSED);
    expect(await close(run)).toMatchObject({ ok: true, value: { moved: false } });

    const open = newRun({ [STATE]: JSON.stringify({ ...OLD, cursor: '2026-12-01T09:05:00.000Z' }) });
    await collect(open, '09');
    await open.files.writeText(SUMMARY, JSON.stringify({ nothingNew: false, needsPlan: true }));
    expect(await close(open, { ...CLOSE, noReceipt: 'by hand' })).toMatchObject({ ok: true, value: { moved: false } });
  });
});

describe('what `done` says itself, with no word on a plan', () => {
  it.each([
    ['a store that was not updated', { ok: false }, { ok: false, error: { cause: 'store-not-updated' } }],
    ['a store that is busy', { storeBusy: true }, { ok: true, value: { moved: false } }],
  ])('%s', async (_why, more, answer) => {
    const run = newRun();
    await collect(run, '09', more);
    await run.files.writeText(SUMMARY, JSON.stringify({ nothingNew: false, needsPlan: true }));

    expect(await close(run)).toMatchObject(answer);
  });

  it('a collect file or a state that cannot be read', async () => {
    const broken = newRun();
    await broken.files.writeText(COLLECT, 'x');
    expect(await close(broken)).toMatchObject({ ok: false });
    const state = newRun({ [STATE]: 'x' });
    await collect(state, '09');
    await state.files.writeText(SUMMARY, JSON.stringify({ needsPlan: true }));
    expect(await close(state)).not.toMatchObject(REFUSED);
  });

  it('a collect that can be the one of another run: also with a reason for no plan', async () => {
    const run = newRun();
    await collect(run, '08');
    await readRun(run, '08', ['<a@mail>']);
    await run.files.writeText(`${HOME}/runs/${stampAt('08')}/collect.json`, await textAt(run.files, COLLECT));
    await collect(run, '09');
    await readRun(run, '09', ['<a@mail>']);

    expect(await close(run)).toMatchObject({ ok: false, error: { cause: 'not-told' } });
    expect(await close(run, { ...CLOSE, noPlan: 'not today' })).toMatchObject({ ok: false, error: { cause: 'not-told' } });
  });
});
