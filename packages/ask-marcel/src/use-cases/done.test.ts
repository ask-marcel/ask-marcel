import { describe, expect, it } from 'bun:test';
import { createFilesFake } from '../test-helpers/files-fake.ts';
import type { FilesFakeSeed } from '../test-helpers/files-fake.ts';
import { createLoggerFake } from '../test-helpers/logger-fake.ts';
import type { LoggerFake } from '../test-helpers/logger-fake.ts';
import type { AccountedPlugin } from '../domain/plugin-receipt.ts';
import type { CloseOptions, Done } from './done.ts';
import type { FolderEntry } from './ports/files.ts';
import { createDone } from './done.ts';

const HOME = 'work/.auto-chef';
const STORE = 'work/.auto-chef/store';
const STATE = `${HOME}/state.json`;
const INDEX = `${STORE}/Mailbox/_meta/messages.jsonl`;
const COLLECT = 'work/collect-output.json';
const STARTED = '2026-11-17T08:00:00.000Z';
const CURSOR = '2026-11-16T08:00:00.000Z';
const SNAPSHOT = 'state/messages-2026-11-17T08-00-00Z.jsonl';
const RUN = `${HOME}/runs/2026-11-17T08-00-00Z`;
const RUN_COLLECT = `${RUN}/collect.json`;
const RUN_RECEIPT = `${RUN}/plugins-applied.json`;
const LAST_RECEIPT = `${HOME}/plugins-applied.json`;
const INPUT = `${RUN}/plugins-input.json`;
const SUMMARY = `${RUN}/changes-summary.json`;
const INDEX_TEXT = '{"utc":"2026-11-17T07:30:00Z","direction":"received","internet_message_id":"<a2@mail>"}\n';

// The collect ends 20 minutes after its start. A collect of an older version has no end time.
const ENDED = '2026-11-17T08:20:00.000Z';
const collectOf = (ok: boolean, startedAt: string = STARTED): string =>
  JSON.stringify({ ok, startedAt, endedAt: ENDED, sources: [{ source: 'decant', status: ok ? 'done' : 'failed', seconds: 30 }], agentPlugins: [] }, undefined, 2);
const stateOf = (cursor: string): string => `${JSON.stringify({ cursor, snapshot: 'state/messages-2026-11-16T08-00-00Z.jsonl' }, undefined, 2)}\n`;

type Ran = { readonly result: Awaited<ReturnType<Done>>; readonly written: Readonly<Record<string, string>>; readonly logger: LoggerFake };

const run = async (seed: FilesFakeSeed, plugins: ReadonlyArray<AccountedPlugin> = [], close?: CloseOptions, agentPlugins: ReadonlyArray<string> = []): Promise<Ran> => {
  const files = createFilesFake(seed);
  const logger = createLoggerFake();
  const result = await createDone({ files, logger, home: HOME, workspace: 'work', storeFolder: STORE, plugins, agentPlugins })(COLLECT, close);
  return { result, written: files.written, logger };
};

// A receipt with no plugin: the close of a workspace with no rule or agent plugin.
const EMPTY_RECEIPT = `${JSON.stringify({ at: ENDED, noReceipt: null, plugins: [], entries: [] }, undefined, 2)}\n`;

const refused = (cause: string, message: string): Awaited<ReturnType<Done>> => ({ ok: false, error: { step: 'done', cause, message } });

describe('closing a run', () => {
  it('after a collect with ok true, done moves the cursor to the end of that collect, so that a file that the collect wrote is news one time only, keeps the message index as the snapshot and keeps the collect summary', async () => {
    const { result, written, logger } = await run({ texts: { [COLLECT]: collectOf(true), [STATE]: stateOf(CURSOR), [INDEX]: INDEX_TEXT } });

    expect(result).toEqual({
      ok: true,
      value: { moved: true, cursor: ENDED, previousCursor: CURSOR, snapshot: SNAPSHOT, collectFile: RUN_COLLECT, stateFile: STATE, receiptFile: RUN_RECEIPT },
    });
    expect(written).toEqual({
      [`${HOME}/${SNAPSHOT}`]: INDEX_TEXT,
      [RUN_COLLECT]: collectOf(true),
      [RUN_RECEIPT]: EMPTY_RECEIPT,
      [LAST_RECEIPT]: EMPTY_RECEIPT,
      [STATE]: `${JSON.stringify({ cursor: ENDED, snapshot: SNAPSHOT }, undefined, 2)}\n`,
    });
    expect(Object.keys(written).at(-1)).toBe(STATE);
    expect(logger.calls).toEqual([{ level: 'info', event: 'run.done', meta: { firstRun: false, entries: 0, noReceipt: false } }]);

    const first = await run({ texts: { [COLLECT]: collectOf(true, '2026-11-17T08:00:00Z'), [INDEX]: INDEX_TEXT } });

    expect(first.result).toEqual({
      ok: true,
      value: { moved: true, cursor: ENDED, previousCursor: null, snapshot: SNAPSHOT, collectFile: RUN_COLLECT, stateFile: STATE, receiptFile: RUN_RECEIPT },
    });
    expect(first.logger.calls).toEqual([{ level: 'info', event: 'run.done', meta: { firstRun: true, entries: 0, noReceipt: false } }]);

    // A collect summary of an older version has no end time: the cursor moves to its start.
    const older = await run({
      texts: { [COLLECT]: JSON.stringify({ ok: true, startedAt: STARTED, sources: [], agentPlugins: [] }), [STATE]: stateOf(CURSOR), [INDEX]: INDEX_TEXT },
    });
    expect(older.result.ok && older.result.value.cursor).toBe(STARTED);
  });

  it('after a collect with ok false, done refuses and the cursor stays, so that the next run reads the same changes again', async () => {
    const { result, written } = await run({ texts: { [COLLECT]: collectOf(false), [STATE]: stateOf(CURSOR), [INDEX]: INDEX_TEXT } });

    expect(result).toEqual(refused('store-not-updated', 'the store was not updated: sign in again, then run collect'));
    expect(written).toEqual({});
  });

  it('after a collect that found the store busy, done keeps the cursor and says so, so that the next run reads the same changes again', async () => {
    const busy = JSON.stringify({
      ok: false,
      startedAt: STARTED,
      storeBusy: true,
      sources: [{ source: 'decant', status: 'busy', seconds: 0, reason: 'a store sync runs' }],
      agentPlugins: [],
    });
    const KEPT = 'a store sync was running at collect: the cursor stays, and the next run reads these changes again';

    const { result, written, logger } = await run({ texts: { [COLLECT]: busy, [STATE]: stateOf(CURSOR), [INDEX]: INDEX_TEXT } });

    expect(result).toEqual({ ok: true, value: { moved: false, cursor: CURSOR, previousCursor: CURSOR, reason: KEPT } });
    expect(written).toEqual({});
    expect(logger.calls).toEqual([{ level: 'info', event: 'run.kept', meta: { reason: 'store-busy' } }]);
    const first = await run({ texts: { [COLLECT]: busy, [INDEX]: INDEX_TEXT } });
    expect(first.result).toEqual({ ok: true, value: { moved: false, cursor: null, previousCursor: null, reason: KEPT } });
  });

  it('when a file of the run cannot be written, done stops with the file error, and the cursor of the last good run stays as it was', async () => {
    const texts = { [COLLECT]: collectOf(true), [STATE]: stateOf(CURSOR), [INDEX]: INDEX_TEXT };

    const noState = await run({ texts, failWriteAt: [STATE] });

    expect(noState.result).toEqual({ ok: false, error: { step: 'writeRun', cause: 'write-failed', message: `cannot write ${STATE}` } });
    expect(Object.keys(noState.written)).toEqual([`${HOME}/${SNAPSHOT}`, RUN_COLLECT, RUN_RECEIPT, LAST_RECEIPT]);

    const noSnapshot = await run({ texts, failWriteAt: [`${HOME}/${SNAPSHOT}`] });

    expect(noSnapshot.result).toEqual({ ok: false, error: { step: 'writeRun', cause: 'write-failed', message: `cannot write ${HOME}/${SNAPSHOT}` } });
    expect(noSnapshot.written).toEqual({});
  });

  it('a collect summary that ended before the cursor is refused, so that the cursor never moves back', async () => {
    const later = '2026-11-17T09:00:00.000Z';

    const { result, written } = await run({ texts: { [COLLECT]: collectOf(true), [STATE]: stateOf(later), [INDEX]: INDEX_TEXT } });

    expect(result).toEqual(refused('old-collect', `the collect ended at ${ENDED}, before the cursor ${later}: the cursor never moves back`));
    expect(written).toEqual({});

    const sameCollectAgain = await run({ texts: { [COLLECT]: collectOf(true), [STATE]: stateOf(ENDED), [INDEX]: INDEX_TEXT } });

    expect(sameCollectAgain.result.ok).toBe(true);
  });

  it('a collect file that is not a collect summary is refused with its reason', async () => {
    const refusedWith = async (text: string | undefined): Promise<Awaited<ReturnType<Done>>> => {
      const ran = await run({ texts: text === undefined ? { [INDEX]: INDEX_TEXT } : { [COLLECT]: text, [INDEX]: INDEX_TEXT } });
      return ran.result;
    };
    const invalid = (reason: string): Awaited<ReturnType<Done>> => ({
      ok: false,
      error: { step: 'readCollect', cause: 'invalid-collect', message: `${COLLECT} is not a collect summary: ${reason}` },
    });

    expect(await refusedWith('Mailbox: 40 converted')).toEqual(invalid('no ok field'));
    expect(await refusedWith(JSON.stringify({ startedAt: STARTED }))).toEqual(invalid('no ok field'));
    expect(await refusedWith(JSON.stringify({ ok: 'true', startedAt: STARTED }))).toEqual(invalid('no ok field'));
    expect(await refusedWith(JSON.stringify({ ok: true }))).toEqual(invalid('no startedAt time'));
    expect(await refusedWith(JSON.stringify({ ok: true, startedAt: 'this morning' }))).toEqual(invalid('no startedAt time'));
    expect(await refusedWith(undefined)).toEqual({ ok: false, error: { step: 'readCollect', cause: 'not-found', message: `no such path: ${COLLECT}` } });
  });

  it('when the store has no message index or the state file cannot be read, done stops and the cursor stays', async () => {
    const noIndex = await run({ texts: { [COLLECT]: collectOf(true), [STATE]: stateOf(CURSOR) } });

    expect(noIndex.result).toEqual({ ok: false, error: { step: 'copySnapshot', cause: 'not-found', message: `no such path: ${INDEX}` } });
    expect(noIndex.written).toEqual({});

    const unreadable = await run({ texts: { [COLLECT]: collectOf(true), [STATE]: stateOf(CURSOR), [INDEX]: INDEX_TEXT }, failReadAt: [STATE] });

    expect(unreadable.result).toEqual({ ok: false, error: { step: 'readState', cause: 'invalid-state', message: `cannot read the cursor in ${STATE}: cannot read ${STATE}` } });
    expect(unreadable.written).toEqual({});
  });
});

const PLAN_COPY: AccountedPlugin = { name: 'plan-copy', hash: 'aaaaaaaaaaaa', always: true };
const TEAM_GOALS: AccountedPlugin = { name: 'team-goals', hash: 'bbbbbbbbbbbb', always: false };
const PLUGINS = [PLAN_COPY, TEAM_GOALS];
const APPLIED = { name: 'plan-copy', hash: 'aaaaaaaaaaaa', result: 'applied', proof: 'the copy on the task' };
const NOT_DUE = { name: 'team-goals', hash: 'bbbbbbbbbbbb', result: 'not-due', why: 'no 1:1 in the next 24 hours' };
const GOOD_TEXTS = { [COLLECT]: collectOf(true), [STATE]: stateOf(CURSOR), [INDEX]: INDEX_TEXT };
const WITH_INPUT: CloseOptions = { pluginsFile: INPUT, noReceipt: null };
const inputOf = (...entries: ReadonlyArray<object>): string => JSON.stringify({ plugins: entries });

describe('closing a run: the receipt of the plugins', () => {
  it('P1: a rule or agent plugin with no receipt input refuses the close, and the cursor stays', async () => {
    const { result, written } = await run({ texts: GOOD_TEXTS }, PLUGINS);

    expect(result).toEqual(refused('invalid-receipt', 'no receipt for: plan-copy, team-goals'));
    expect(written).toEqual({});
  });

  it('P2: an entry with the current hash for each plugin moves the cursor and writes the receipt of the run and the last receipt', async () => {
    const { result, written } = await run({ texts: { ...GOOD_TEXTS, [INPUT]: inputOf(APPLIED, NOT_DUE) } }, PLUGINS, WITH_INPUT);

    expect(result).toMatchObject({ ok: true, value: { moved: true, cursor: ENDED, receiptFile: RUN_RECEIPT } });
    const receipt = {
      at: ENDED,
      noReceipt: null,
      plugins: [
        { name: 'plan-copy', hash: 'aaaaaaaaaaaa' },
        { name: 'team-goals', hash: 'bbbbbbbbbbbb' },
      ],
      entries: [
        { ...APPLIED, why: null },
        { ...NOT_DUE, proof: null },
      ],
    };
    expect(JSON.parse(written[RUN_RECEIPT] ?? '')).toEqual(receipt);
    expect(written[LAST_RECEIPT]).toBe(written[RUN_RECEIPT]);
    expect(Object.keys(written).at(-1)).toBe(STATE);
  });

  it('P3, P4, P10 and P11: a changed file, a missing entry, an unknown name or a missing proof refuses, and nothing is written', async () => {
    const cases: ReadonlyArray<readonly [string, string]> = [
      [inputOf({ ...APPLIED, hash: 'cccccccccccc' }, NOT_DUE), 'changed during the run: plan-copy: read it again (`plugins`), then write the receipt again'],
      [inputOf(APPLIED), 'no receipt for: team-goals'],
      [inputOf(APPLIED, NOT_DUE, { ...NOT_DUE, name: 'tickets' }), 'no rule or agent plugin named: tickets'],
      [inputOf({ ...APPLIED, proof: '' }, NOT_DUE), 'plan-copy: applied needs proof'],
    ];
    for (const [input, message] of cases) {
      const { result, written } = await run({ texts: { ...GOOD_TEXTS, [INPUT]: input } }, PLUGINS, WITH_INPUT);
      expect([message, result, written]).toEqual([message, refused('invalid-receipt', message), {}]);
    }
  });

  it('a receipt input that cannot be read, or that is not the input form, refuses with the file', async () => {
    const missing = await run({ texts: GOOD_TEXTS }, PLUGINS, WITH_INPUT);
    const wrong = await run({ texts: { ...GOOD_TEXTS, [INPUT]: '[]' } }, PLUGINS, WITH_INPUT);

    expect(missing.result).toEqual(refused('not-found', `no such path: ${INPUT}`));
    expect(wrong.result).toEqual(refused('invalid-receipt', `${INPUT}: the receipt input must be { "plugins": [{ "name", "hash", "result", "proof" (and "files") or "why" }] }`));
  });

  it('P8, P17, P18 and P20: with nothing new, only the always plugins need an entry; with no summary of changes, each plugin does', async () => {
    const nothingNew = { ...GOOD_TEXTS, [SUMMARY]: JSON.stringify({ nothingNew: true }) };

    const somethingNew = { ...GOOD_TEXTS, [SUMMARY]: JSON.stringify({ nothingNew: false }), [INPUT]: inputOf(APPLIED) };
    const ran = [
      await run({ texts: nothingNew }, PLUGINS),
      await run({ texts: { ...nothingNew, [INPUT]: inputOf(APPLIED) } }, PLUGINS, WITH_INPUT),
      await run({ texts: nothingNew }, [TEAM_GOALS]),
      await run({ texts: { ...nothingNew, [INPUT]: inputOf(APPLIED, NOT_DUE) } }, PLUGINS, WITH_INPUT),
      await run({ texts: somethingNew }, PLUGINS, WITH_INPUT),
      await run({ texts: { ...GOOD_TEXTS, [INPUT]: inputOf(APPLIED) } }, PLUGINS, WITH_INPUT),
    ].map((one) => one.result);

    expect(ran[0]).toEqual(refused('invalid-receipt', 'no receipt for: plan-copy'));
    for (const at of [1, 2, 3]) expect([at, ran[at]]).toMatchObject([at, { ok: true, value: { moved: true } }]);
    expect(ran.slice(4)).toEqual([refused('invalid-receipt', 'no receipt for: team-goals'), refused('invalid-receipt', 'no receipt for: team-goals')]);
  });

  it('P12: a close by hand moves the cursor with no entry, and the receipt keeps the reason', async () => {
    const { result, written, logger } = await run({ texts: GOOD_TEXTS }, PLUGINS, { pluginsFile: null, noReceipt: 'the owner closed by hand' });

    expect(result).toMatchObject({ ok: true, value: { moved: true } });
    expect(JSON.parse(written[LAST_RECEIPT] ?? '')).toMatchObject({ noReceipt: 'the owner closed by hand', entries: [] });
    expect(logger.calls).toEqual([{ level: 'info', event: 'run.done', meta: { firstRun: false, entries: 0, noReceipt: true } }]);
  });

  it('P21: phase 2 with no new collect closes the same collect again: done checks the receipt and writes it, and the cursor and the snapshot stay', async () => {
    const closed = { ...GOOD_TEXTS, [STATE]: stateOf(ENDED) };

    const { result, written, logger } = await run({ texts: { ...closed, [INPUT]: inputOf(APPLIED, NOT_DUE) } }, PLUGINS, WITH_INPUT);

    expect(result).toEqual({ ok: true, value: { moved: false, cursor: ENDED, previousCursor: ENDED, reason: 'the run was closed before: only the receipt is new' } });
    expect(Object.keys(written)).toEqual([RUN_RECEIPT, LAST_RECEIPT]);
    expect(JSON.parse(written[LAST_RECEIPT] ?? '')).toMatchObject({ at: ENDED, entries: [{ name: 'plan-copy' }, { name: 'team-goals' }] });
    expect(logger.calls).toEqual([{ level: 'info', event: 'run.receipt', meta: { entries: 2, noReceipt: false } }]);

    const wrong = await run({ texts: closed }, PLUGINS);
    expect([wrong.result, wrong.written]).toEqual([refused('invalid-receipt', 'no receipt for: plan-copy, team-goals'), {}]);
    const failed = await run({ texts: { ...closed, [INPUT]: inputOf(APPLIED, NOT_DUE) }, failWriteAt: [LAST_RECEIPT] }, PLUGINS, WITH_INPUT);
    expect(failed.result).toEqual({ ok: false, error: { step: 'writeRun', cause: 'write-failed', message: `cannot write ${LAST_RECEIPT}` } });
  });

  it('P14: a busy store keeps the cursor with no check and no receipt', async () => {
    const busy = JSON.stringify({ ok: false, startedAt: STARTED, storeBusy: true, sources: [], agentPlugins: [] });

    const { result, written } = await run({ texts: { ...GOOD_TEXTS, [COLLECT]: busy } }, PLUGINS);

    expect(result).toMatchObject({ ok: true, value: { moved: false } });
    expect(written).toEqual({});
  });
});

const applied = (files?: ReadonlyArray<string>): string =>
  inputOf({ name: 'notes', hash: 'dddddddddddd', result: 'applied', proof: 'the new notes are read', ...(files !== undefined && { files }) });
const fileAt = (name: string, modifiedAt: string, isFolder = false): FolderEntry => ({ name, modifiedAt, isFolder });

describe('closing a run: the files that a plugin left', () => {
  const NOTES: AccountedPlugin = { name: 'notes', hash: 'dddddddddddd', always: false };
  const DATA = 'work/.auto-chef/data/notes';
  const entries = {
    [DATA]: [fileAt('new.md', '2026-11-17T08:05:00.000Z'), fileAt('at-start.md', STARTED), fileAt('old.md', '2026-11-17T07:59:59.000Z'), fileAt('folder', ENDED, true)],
  };
  const close = async (files?: ReadonlyArray<string>): Promise<Ran> =>
    run({ texts: { ...GOOD_TEXTS, [INPUT]: applied(files) }, entries, failEntriesAt: ['work/locked'] }, [NOTES], WITH_INPUT, ['notes']);

  it('a file that changed after the start of the collect passes, by a path from the workspace or a full path, and the receipt keeps the list', async () => {
    const files = ['.auto-chef/data/notes/new.md', '.auto-chef/data/notes/at-start.md'];
    const { result, written } = await close(files);
    const none = await close([]);
    const full = await run({ texts: { ...GOOD_TEXTS, [INPUT]: applied(['C:/notes/new.md']) }, entries: { 'C:/notes': [fileAt('new.md', ENDED)] } }, [NOTES], WITH_INPUT, ['notes']);

    expect([result.ok, none.result.ok, full.result.ok]).toEqual([true, true, true]);
    expect(JSON.parse(written[RUN_RECEIPT] ?? '')).toMatchObject({ entries: [{ name: 'notes', files }] });
  });

  it('no list, a file that is not there, a folder, an old file or a file named two times refuses, and the cursor stays', async () => {
    const cases: ReadonlyArray<readonly [ReadonlyArray<string> | undefined, string]> = [
      [undefined, 'notes: an agent plugin that is applied needs files, the list of the files that it left in this run ([] for no file)'],
      [['.auto-chef/data/notes/new.md', '.auto-chef/data/notes/gone.md'], `notes: files names ${DATA}/gone.md, and there is no such file`],
      [['.auto-chef/data/other/new.md'], 'notes: files names work/.auto-chef/data/other/new.md, and there is no such file'],
      [['.auto-chef/data/notes/folder'], `notes: files names ${DATA}/folder, and there is no such file`],
      [['locked/new.md'], 'notes: files names work/locked/new.md: cannot list work/locked'],
      [['.auto-chef/data/notes/old.md'], `notes: files names ${DATA}/old.md, and it did not change after the start of the collect (${STARTED})`],
      [['.auto-chef/data/notes/new.md', '.auto-chef/data/notes/new.md'], `notes: files names ${DATA}/new.md two times`],
    ];
    for (const [files, message] of cases) {
      const { result, written } = await close(files);
      expect([message, result, written]).toEqual([message, refused('invalid-receipt', message), {}]);
    }
  });
});
