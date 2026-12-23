import { describe, expect, it } from 'bun:test';
import type { Result } from '../domain/result.ts';
import { err, ok } from '../domain/result.ts';
import { createClockFake } from '../test-helpers/clock-fake.ts';
import type { FilesFake, FilesFakeSeed } from '../test-helpers/files-fake.ts';
import { createFilesFake } from '../test-helpers/files-fake.ts';
import type { LoggerFake } from '../test-helpers/logger-fake.ts';
import { createLoggerFake } from '../test-helpers/logger-fake.ts';
import type { ProcessesFake } from '../test-helpers/processes-fake.ts';
import { createProcessesFake } from '../test-helpers/processes-fake.ts';
import type { FolderEntry } from './ports/files.ts';
import type { ProcessError, ProcessRun } from './ports/processes.ts';
import { createWritePlan } from './write-plan.ts';

const NOW = '2026-12-17T09:15:00.000Z';
const WORK = 'C:/work';
const HOME = `${WORK}/.auto-chef`;
const RUN = `${HOME}/runs/2026-12-17T08-00-00Z`;
const COLLECT = `${RUN}/collect.json`;
const MOVES = `${RUN}/moves.json`;
const WRITES = `${RUN}/writes`;
const OFFERS = `${WRITES}/offers/ops.json`;
const BATCH = `${HOME}/writes/2026-12-17T09-15-00Z.json`;
const TABLE = `${RUN}/write-batch.md`;

const COLLECT_TEXT = JSON.stringify({ ok: true, startedAt: '2026-12-17T08:00:00.000Z', endedAt: '2026-12-17T08:20:00.000Z', storeBusy: false });
const move = (name: string): Readonly<Record<string, unknown>> => ({
  thread: `Mailbox/${name}.md`,
  subject: `Subject ${name}`,
  from: 'Inbox',
  to: 'Waiting',
  rule: null,
  summary: 'They must answer.',
  last: '2026-12-16T08:00:00Z',
  messages: [{ id: `AAMk-${name}`, key: `<${name}@mail>` }],
});
const listOf = (moves: ReadonlyArray<unknown>): string => JSON.stringify({ version: 1, at: NOW, moves });
const OP = { op: 'add', list: 'Tasks', title: 'Send the offer' };
const TODO = JSON.stringify({ todo: [{ why: 'A promise.', op: OP }] });
const CALENDAR = JSON.stringify({ calendar: [{ why: 'Prep time.', command: 'create-calendar-draft', options: { subject: 'Prep' } }] });

const entry = (name: string, isFolder = true): FolderEntry => ({ name, isFolder, modifiedAt: NOW });
const TEXTS = { [COLLECT]: COLLECT_TEXT, [MOVES]: listOf([move('a'), move('b')]), [OFFERS]: TODO, [`${WRITES}/agenda/ops.json`]: CALENDAR, [`${WRITES}/notes.txt/ops.json`]: TODO };
const SEED: FilesFakeSeed = { texts: TEXTS, entries: { [WRITES]: [entry('offers'), entry('agenda'), entry('empty'), entry('notes.txt', false)] } };

const commandOf = (rest: string): string => `ask-marcel-office-write ${rest} --dry-run --output=json`;
const ADD = commandOf(`apply-todo-ops --file=${WRITES}/line-1.json`);
const PREP = commandOf('create-calendar-draft --subject=Prep');
const MOVE_A = commandOf(`move-mail-message --ids-file=${WRITES}/line-3.txt --to=Waiting`);
const MOVE_B = commandOf(`move-mail-message --ids-file=${WRITES}/line-4.txt --to=Waiting`);

type Outcome = Result<ProcessRun, ProcessError>;

const printed = (exitCode: number, document: unknown): Outcome => ok({ exitCode, output: JSON.stringify(document) });
const dryRun = (before?: unknown): Outcome => printed(0, { ok: true, data: { dryRun: true, command: 'x', changes: [{ action: 'x', target: '/x', before }] } });
const failed = (error: string, errorCode: string): Outcome => printed(1, { ok: false, error, errorCode });
const GOOD = { [ADD]: dryRun(), [PREP]: dryRun(), [MOVE_A]: dryRun({ messageId: 'AAMk-a' }), [MOVE_B]: dryRun({ messageId: 'AAMk-b' }) };

type Ran = { readonly result: unknown; readonly files: FilesFake; readonly processes: ProcessesFake; readonly logger: LoggerFake };

const run = async (outcomes: Readonly<Record<string, Outcome>> = {}, seed: FilesFakeSeed = {}): Promise<Ran> => {
  const files = createFilesFake({ ...SEED, ...seed });
  const processes = createProcessesFake({ ...GOOD, ...outcomes });
  const logger = createLoggerFake();
  const writePlan = createWritePlan({ files, processes, clock: createClockFake(NOW, 0), logger, workspace: WORK, home: HOME });
  return { result: await writePlan(COLLECT), files, processes, logger };
};
const withTexts = (texts: Readonly<Record<string, string>>): FilesFakeSeed => ({ texts: { ...TEXTS, ...texts } });
const stopped = (cause: string, message: string): unknown => ({ ok: false, error: { step: 'writePlan', cause, message } });
const linesIn = (files: FilesFake): ReadonlyArray<unknown> => JSON.parse(files.written[BATCH] ?? '{}').lines;

describe('write plan: the batch of a run', () => {
  it('moves and two groups of ops give one batch file and one table; each program start is a dry run', async () => {
    const { result, files, processes, logger } = await run();

    expect(result).toEqual({ ok: true, value: { batch: '2026-12-17T09-15-00Z', file: BATCH, table: TABLE, planned: 4, refused: [] } });
    const options = { cwd: WORK, timeoutMs: 120_000, wholeStdout: true };
    const commands = [ADD, PREP, MOVE_A, MOVE_B].map((command) => ({ command: command.split(' '), ...options }));
    expect(processes.started).toEqual(commands);
    expect(files.written[`${WRITES}/line-1.json`]).toBe(JSON.stringify({ ops: [OP] }));
    expect(files.written[`${WRITES}/line-3.txt`]).toBe('AAMk-a\n');
    const collect = { collectStartedAt: '2026-12-17T08:00:00.000Z', collectedAt: '2026-12-17T08:20:00.000Z' };
    expect(JSON.parse(files.written[BATCH] ?? '')).toMatchObject({ version: 1, id: '2026-12-17T09-15-00Z', run: RUN, ...collect });
    expect(linesIn(files)).toHaveLength(4);
    expect(linesIn(files)[2]).toEqual({
      n: 3,
      kind: 'move',
      command: 'move-mail-message',
      options: { to: 'Waiting' },
      op: null,
      thread: 'Mailbox/a.md',
      from: 'Inbox',
      last: '2026-12-16T08:00:00Z',
      messages: [{ id: 'AAMk-a', key: '<a@mail>' }],
      title: 'Subject a',
      why: 'They must answer.',
      state: 'planned',
      before: [{ messageId: 'AAMk-a' }],
      reason: null,
    });
    expect(files.written[TABLE]).toContain('| 1 | Send the offer | add (list: Tasks) | A promise. |');
    expect(logger.calls).toEqual([{ level: 'info', event: 'writes.planned', meta: { planned: 4, refused: 0 } }]);
  });

  it('a refused line does not stop the other lines, and the answer names it', async () => {
    const reason = '--list: no list with this name';
    const { result, files } = await run({ [ADD]: failed(reason, 'list_not_found') });

    expect(result).toMatchObject({ ok: true, value: { planned: 3, refused: [{ n: 1, title: 'Send the offer', reason }] } });
    expect(linesIn(files)[0]).toMatchObject({ state: 'refused', reason });
  });

  it('a move to a folder that no batch can use is refused, and its dry run does not start', async () => {
    const moves = listOf([move('a'), { ...move('b'), to: 'Outbox' }]);
    const { result, processes } = await run({}, withTexts({ [MOVES]: moves }));

    expect(result).toMatchObject({ ok: true, value: { planned: 3, refused: [{ n: 4, title: 'Subject b', reason: 'a batch never moves mail to Outbox' }] } });
    expect(processes.started).toHaveLength(3);
  });

  it('no move list, or a file of the wrong form, stops the run before the first program start', async () => {
    const noList = await run({}, { texts: { [COLLECT]: COLLECT_TEXT } });
    const noCollect = await run({}, { texts: {} });
    const badOps = await run({}, withTexts({ [OFFERS]: JSON.stringify({ mail: [] }) }));
    const unread = await run({}, { failReadAt: [OFFERS] });
    const noFolder = await run({}, { failEntriesAt: [WRITES] });

    expect(noList.result).toEqual(stopped('not-found', `no move list of the run: run plan first (no such path: ${MOVES})`));
    expect(noCollect.result).toMatchObject({ ok: false, error: { step: 'readCollect' } });
    expect(badOps.result).toEqual(stopped('invalid-ops', `${OFFERS}: unknown field mail`));
    expect(unread.result).toEqual(stopped('read-failed', `cannot read ${OFFERS}`));
    expect(noFolder.result).toEqual(stopped('read-failed', `cannot list ${WRITES}`));
    for (const ran of [noList, noCollect, badOps, unread, noFolder]) {
      expect(ran.processes.started).toEqual([]);
      expect(ran.files.written).toEqual({});
    }
  });

  it('a move list that plan did not write in this form stops the run', async () => {
    const withMessages = (messages: unknown): string => listOf([move('a'), { ...move('a'), messages }]);
    const wrong = [
      'x',
      '{}',
      listOf([null]),
      listOf([{ ...move('a'), to: 3 }]),
      listOf([{ ...move('a'), subject: 3 }]),
      listOf([{ ...move('a'), last: undefined }]),
      withMessages([]),
      withMessages('AAMk-a'),
      withMessages([null]),
      withMessages([
        { id: 'AAMk-a', key: 'k' },
        { id: '', key: 'k' },
      ]),
      withMessages([{ id: 'AAMk-a' }]),
    ];
    for (const text of wrong) {
      const ran = await run({}, withTexts({ [MOVES]: text }));
      expect([text, ran.result]).toEqual([text, stopped('invalid-moves', `${MOVES} is not a move list of plan: run plan again`)]);
      expect(ran.processes.started).toEqual([]);
    }
  });

  it('no sign-in, a program that does not start, or an answer that is not JSON stops the run with no batch', async () => {
    const noSignIn = await run({ [PREP]: failed('no token', 'not_authenticated') });
    const noProgram = await run({ [PREP]: err({ kind: 'not-started', message: 'not found' }) });
    const noJson = await run({ [PREP]: ok({ exitCode: 0, output: 'boom' }) });

    expect(noSignIn.result).toEqual(stopped('no-dry-run', 'line 2 (create-calendar-draft): no token'));
    expect(noProgram.result).toEqual(stopped('not-started', 'line 2 (create-calendar-draft): not found'));
    expect(noJson.result).toEqual(stopped('no-dry-run', 'line 2 (create-calendar-draft): ask-marcel-office-write gave no dry run'));
    for (const ran of [noSignIn, noProgram, noJson]) {
      expect(ran.processes.started).toHaveLength(2);
      expect(Object.keys(ran.files.written)).toEqual([`${WRITES}/line-1.json`]);
    }
  });

  it('with no move and no ops file there is no batch, and the answer says so', async () => {
    const { result, files, processes } = await run({}, { texts: { [COLLECT]: COLLECT_TEXT, [MOVES]: listOf([]) }, entries: {} });

    expect(result).toEqual({ ok: true, value: { batch: null, file: null, table: null, planned: 0, refused: [] } });
    expect(files.written).toEqual({});
    expect(processes.started).toEqual([]);
  });

  it('a file that cannot be written stops the run with its reason', async () => {
    const input = await run({}, { failWriteAt: [`${WRITES}/line-1.json`] });
    const batch = await run({}, { failWriteAt: [BATCH] });

    expect(input.result).toEqual(stopped('write-failed', `cannot write ${WRITES}/line-1.json`));
    expect(input.processes.started).toEqual([]);
    expect(batch.result).toEqual(stopped('write-failed', `cannot write ${BATCH}`));
    expect(batch.files.written[TABLE]).toBeUndefined();
  });
});
