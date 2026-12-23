import { describe, expect, it } from 'bun:test';
import type { Plugin } from '../domain/plugin.ts';
import { pluginNameUnsafe } from '../domain/plugin.ts';
import { createClockFake } from '../test-helpers/clock-fake.ts';
import { createFilesFake } from '../test-helpers/files-fake.ts';
import type { FilesFakeSeed } from '../test-helpers/files-fake.ts';
import { createLoggerFake } from '../test-helpers/logger-fake.ts';
import type { LoggerFake } from '../test-helpers/logger-fake.ts';
import type { FolderEntry } from './ports/files.ts';
import type { Tidy, TidySummary } from './tidy.ts';
import { createTidy } from './tidy.ts';

const NOW = '2026-11-18T08:00:00.000Z';
const HOME = 'work/.auto-chef';
const MEMORY = `${HOME}/memory`;
const ARCHIVE = `${MEMORY}/archive`;

const folder = (name: string, modifiedAt: string = NOW): FolderEntry => ({ name, isFolder: true, modifiedAt });
const entry = (name: string, modifiedAt: string = NOW): FolderEntry => ({ name, isFolder: false, modifiedAt });

type Ran = {
  readonly result: Awaited<ReturnType<Tidy>>;
  readonly written: Readonly<Record<string, string>>;
  readonly removed: ReadonlyArray<string>;
  readonly logger: LoggerFake;
};

const run = async (seed: FilesFakeSeed, plugins: ReadonlyArray<Plugin> = [], withArchives = false): Promise<Ran> => {
  const files = createFilesFake(seed);
  const logger = createLoggerFake();
  const tidy = createTidy({ files, clock: createClockFake(NOW, 0), logger, home: HOME });
  return { result: await tidy(plugins, { deleteArchives: withArchives }), written: files.written, removed: files.removed, logger };
};

const summary = (fields: Partial<TidySummary>): Awaited<ReturnType<Tidy>> => ({
  ok: true,
  value: { deleted: [], moved: [], unreadRows: [], expiredArchives: [], expiredRows: [], ...fields },
});

const table = (title: string, header: string, rows: ReadonlyArray<string>): string => {
  const columns = header.split('|').length - 2;
  return [`# ${title}`, '', header, `|${':---|'.repeat(columns)}`, ...rows, ''].join('\n');
};
const DECISIONS_HEAD = '| Date | Topic | Question | Answer | Recommended | Source |';
const FOLLOW_UPS_HEAD = '| Since | Who | What | Chase on | Thread or chat | State |';
const KEY_DATES_HEAD = '| Date | What | Source | Who |';
const archiveOf = (header: string, rows: ReadonlyArray<string>): string => {
  const columns = header.split('|').length - 2;
  return [header, `|${':---|'.repeat(columns)}`, ...rows, ''].join('\n');
};

const stopped = (cause: string, message: string): Awaited<ReturnType<Tidy>> => ({ ok: false, error: { step: 'tidyFiles', cause, message } });

const learnStopped = (cause: string, message: string): Awaited<ReturnType<Tidy>> => ({ ok: false, error: { step: 'tidyLearn', cause, message } });

describe('tidying the workspace at the end of a run', () => {
  it('tidy deletes the run folders older than 2 days, the research cache entries older than 14 days and each snapshot that the state file does not name', async () => {
    const seed: FilesFakeSeed = {
      texts: {
        [`${HOME}/state.json`]: JSON.stringify({ cursor: '2026-11-16T08:00:00.000Z', snapshot: 'state/messages-2026-11-16T08-00-00Z.jsonl' }),
        [`${MEMORY}/key-dates.md`]: '# Key dates\n\nNo date yet.\n',
        [`${HOME}/learn/candidates.md`]: '| Date | Output | Pattern | Example | Count |\n|:---|:---|:---|:---|:---|\n| 2026-11-17 | Plan row | No FYI rows | - | 1 |\n',
      },
      entries: {
        [`${HOME}/runs`]: [folder('2026-11-15T08-00-00Z'), folder('2026-11-16T08-00-00Z'), folder('2026-11-17T07-55-00Z'), folder('notes')],
        [`${HOME}/research-cache`]: [entry('a.md', '2026-11-03T07:00:00.000Z'), entry('b.md', '2026-11-04T08:00:00.000Z'), folder('topic-x', '2026-10-01T00:00:00.000Z')],
        [`${HOME}/state`]: [entry('messages-2026-11-16T08-00-00Z.jsonl'), entry('messages-2026-11-15T08-00-00Z.jsonl'), entry('notes.txt')],
      },
    };

    const { result, removed, written, logger } = await run(seed);

    const deleted = ['runs/2026-11-15T08-00-00Z', 'research-cache/a.md', 'research-cache/topic-x', 'state/messages-2026-11-15T08-00-00Z.jsonl'];
    expect(result).toEqual(summary({ deleted }));
    expect(removed).toEqual(deleted.map((path) => `${HOME}/${path}`));
    expect(written).toEqual({});
    expect(logger.calls).toEqual([{ level: 'info', event: 'workspace.tidied', meta: { deleted: 4, moved: 0, unreadRows: 0 } }]);

    const firstRun = await run({ entries: { [`${HOME}/state`]: [entry('messages-2026-11-15T08-00-00Z.jsonl')] } });

    expect(firstRun.removed).toEqual([]);
  });

  it('tidy moves each decision older than 30 days to the archive of its month, under the same table header', async () => {
    const rows = [
      '| 2026-09-15 | Fair | Go? | No | No | chat |',
      '| 2026-09-30 | Fair | Again? | No | No | chat |',
      '| 2026-10-10 | Invoices | Folder? | Finance | Finance | chat |',
      '| 2026-10-19 | Booking | Chase? | No | Yes | mail |',
      '| 2026-11-17 | Roadmap | Date? | 25 Nov | 25 Nov | chat |',
    ];
    const october = archiveOf(DECISIONS_HEAD, ['| 2026-10-02 | Rates | Accept? | Yes | Yes | mail |']);
    const seed = { texts: { [`${MEMORY}/decisions.md`]: table('Decisions', DECISIONS_HEAD, rows), [`${ARCHIVE}/2026-10/decisions.md`]: october } };

    const { result, written } = await run(seed);

    expect(result).toEqual(
      summary({
        moved: [
          { file: 'decisions.md', to: 'memory/archive/2026-09/decisions.md', rows: 2 },
          { file: 'decisions.md', to: 'memory/archive/2026-10/decisions.md', rows: 1 },
        ],
      })
    );
    expect(written).toEqual({
      [`${ARCHIVE}/2026-09/decisions.md`]: archiveOf(DECISIONS_HEAD, rows.slice(0, 2)),
      [`${ARCHIVE}/2026-10/decisions.md`]: `${october}${rows[2]}\n`,
      [`${MEMORY}/decisions.md`]: table('Decisions', DECISIONS_HEAD, rows.slice(3)),
    });
    expect(Object.keys(written).at(-1)).toBe(`${MEMORY}/decisions.md`);
  });

  it('tidy moves each closed follow-up to the archive of the month it closed', async () => {
    const rows = [
      '| 2026-11-01 | Sam Lee | Booking fix | 2026-11-20 | Mailbox/threads/a | open |',
      '| 2026-10-20 | Robin | Roadmap deck | 2026-11-10 | chat | closed 2026-11-12 |',
      '| 2026-10-02 | Chris | Rates | 2026-10-15 | mail | chased 2026-10-16 |',
      '| 2026-09-02 | Kim | Invoice | 2026-09-15 | mail | closed 2026-10-31 |',
    ];

    const { result, written } = await run({ texts: { [`${MEMORY}/follow-ups.md`]: table('Follow-ups', FOLLOW_UPS_HEAD, rows) } });

    expect(result).toEqual(
      summary({
        moved: [
          { file: 'follow-ups.md', to: 'memory/archive/2026-11/follow-ups.md', rows: 1 },
          { file: 'follow-ups.md', to: 'memory/archive/2026-10/follow-ups.md', rows: 1 },
        ],
      })
    );
    expect(written[`${ARCHIVE}/2026-11/follow-ups.md`]).toBe(archiveOf(FOLLOW_UPS_HEAD, [rows[1] ?? '']));
    expect(written[`${MEMORY}/follow-ups.md`]).toBe(table('Follow-ups', FOLLOW_UPS_HEAD, [rows[0] ?? '', rows[2] ?? '']));
  });

  it('tidy moves each key date more than 7 days in the past to the archive', async () => {
    const rows = [
      '| 2026-11-30 | Roadmap | mail | Robin |',
      '| 2026-11-11 | Audit | mail | Chris |',
      '| 2026-11-10 | Freeze | chat | Owner |',
      '| 2026-10-01 | Fair | mail | Owner |',
    ];

    const { result, written } = await run({ texts: { [`${MEMORY}/key-dates.md`]: table('Key dates', KEY_DATES_HEAD, rows) } });

    expect(result).toEqual(
      summary({
        moved: [
          { file: 'key-dates.md', to: 'memory/archive/2026-11/key-dates.md', rows: 1 },
          { file: 'key-dates.md', to: 'memory/archive/2026-10/key-dates.md', rows: 1 },
        ],
      })
    );
    expect(written[`${MEMORY}/key-dates.md`]).toBe(table('Key dates', KEY_DATES_HEAD, rows.slice(0, 2)));
  });

  it('a row with a date that tidy cannot read stays in the active file and is named in the output', async () => {
    const decisions = table('Decisions', DECISIONS_HEAD, ['| next week | Fair | Go? | No | No | chat |', '| 2026-10-01 | Rates | Accept? | Yes | Yes | mail |']);
    const followUps = table('Follow-ups', FOLLOW_UPS_HEAD, ['| 2026-10-20 | Robin | Roadmap deck | 2026-11-10 | chat | closed soon |']);
    const keyDates = table('Key dates', KEY_DATES_HEAD, ['| 2026-02-30 | Audit | mail | Chris |', '| 2026-13-01 | Fair | mail | Owner |']);

    const { result, written } = await run({ texts: { [`${MEMORY}/decisions.md`]: decisions, [`${MEMORY}/follow-ups.md`]: followUps, [`${MEMORY}/key-dates.md`]: keyDates } });

    expect(result).toEqual(
      summary({
        moved: [{ file: 'decisions.md', to: 'memory/archive/2026-10/decisions.md', rows: 1 }],
        unreadRows: [
          { file: 'decisions.md', row: '| next week | Fair | Go? | No | No | chat |' },
          { file: 'follow-ups.md', row: '| 2026-10-20 | Robin | Roadmap deck | 2026-11-10 | chat | closed soon |' },
          { file: 'key-dates.md', row: '| 2026-02-30 | Audit | mail | Chris |' },
          { file: 'key-dates.md', row: '| 2026-13-01 | Fair | mail | Owner |' },
        ],
      })
    );
    expect(written[`${MEMORY}/decisions.md`]).toBe(table('Decisions', DECISIONS_HEAD, ['| next week | Fair | Go? | No | No | chat |']));
    expect(Object.keys(written)).toEqual([`${ARCHIVE}/2026-10/decisions.md`, `${MEMORY}/decisions.md`]);
  });

  it('when a file cannot be written, tidy stops with the file error, and the row stays in the active file', async () => {
    const decisions = table('Decisions', DECISIONS_HEAD, ['| 2026-10-01 | Rates | Accept? | Yes | Yes | mail |']);

    const noActive = await run({ texts: { [`${MEMORY}/decisions.md`]: decisions }, failWriteAt: [`${MEMORY}/decisions.md`] });

    expect(noActive.result).toEqual({ ok: false, error: { step: 'tidyMemory', cause: 'write-failed', message: `cannot write ${MEMORY}/decisions.md` } });
    expect(Object.keys(noActive.written)).toEqual([`${ARCHIVE}/2026-10/decisions.md`]);

    const noArchive = await run({ texts: { [`${MEMORY}/decisions.md`]: decisions }, failWriteAt: [`${ARCHIVE}/2026-10/decisions.md`] });

    expect(noArchive.result).toEqual({ ok: false, error: { step: 'tidyMemory', cause: 'write-failed', message: `cannot write ${ARCHIVE}/2026-10/decisions.md` } });
    expect(noArchive.written).toEqual({});
  });

  it('tidy lists each archive month older than 12 months, and it deletes them only with the owner yes', async () => {
    const seed = { entries: { [ARCHIVE]: [folder('2025-10'), folder('2025-11'), folder('2026-10'), entry('README.md')] } };

    const listed = await run(seed);

    expect(listed.result).toEqual(summary({ expiredArchives: ['2025-10'] }));
    expect(listed.removed).toEqual([]);

    const deleted = await run(seed, [], true);

    expect(deleted.result).toEqual(summary({ deleted: ['memory/archive/2025-10'], expiredArchives: ['2025-10'] }));
    expect(deleted.removed).toEqual([`${ARCHIVE}/2025-10`]);
  });

  it('tidy deletes each data file of a plugin that is older than the keep_days of that plugin, and a plugin with no keep_days keeps its data', async () => {
    const tickets: Plugin = { name: pluginNameUnsafe('tickets'), kind: 'script', rules: '', run: 'bun tickets.ts', keepDays: 7 };
    const transcripts: Plugin = { name: pluginNameUnsafe('transcripts'), kind: 'agent', rules: '', keepDays: 30 };
    const commits: Plugin = { name: pluginNameUnsafe('commits'), kind: 'script', rules: '', run: 'bun commits.ts' };
    const old = '2026-10-01T00:00:00.000Z';
    const seed = {
      entries: {
        [`${HOME}/data/tickets`]: [entry('2026-11-10.json', '2026-11-10T08:00:00.000Z'), entry('2026-11-11.json', '2026-11-11T08:00:00.000Z'), folder('2026-10', old)],
        [`${HOME}/data/commits`]: [entry('2026-10-01.md', old)],
      },
    };

    const { result, removed } = await run(seed, [tickets, transcripts, commits]);

    expect(result).toEqual(summary({ deleted: ['data/tickets/2026-11-10.json', 'data/tickets/2026-10'] }));
    expect(removed).toEqual([`${HOME}/data/tickets/2026-11-10.json`, `${HOME}/data/tickets/2026-10`]);
  });

  it('when a folder cannot be listed, a file cannot be removed or the state file cannot be read, tidy stops with the file error', async () => {
    const runs = { [`${HOME}/runs`]: [folder('2026-11-15T08-00-00Z')] };

    const noList = await run({ entries: runs, failEntriesAt: [`${HOME}/research-cache`] });

    expect(noList.result).toEqual(stopped('read-failed', `cannot list ${HOME}/research-cache`));
    expect(noList.removed).toEqual([]);

    const noRemove = await run({ entries: runs, failRemoveAt: [`${HOME}/runs/2026-11-15T08-00-00Z`] });

    expect(noRemove.result).toEqual(stopped('remove-failed', `cannot remove ${HOME}/runs/2026-11-15T08-00-00Z`));

    const noState = await run({ entries: runs, texts: { [`${HOME}/state.json`]: '{}' }, failReadAt: [`${HOME}/state.json`] });

    expect(noState.result).toEqual({
      ok: false,
      error: { step: 'readState', cause: 'invalid-state', message: `cannot read the cursor in ${HOME}/state.json: cannot read ${HOME}/state.json` },
    });
    expect(noState.removed).toEqual([]);

    const noMemory = await run({ entries: runs, texts: { [`${MEMORY}/decisions.md`]: '# Decisions' }, failReadAt: [`${MEMORY}/decisions.md`] });

    expect(noMemory.result).toEqual({ ok: false, error: { step: 'tidyMemory', cause: 'read-failed', message: `cannot read ${MEMORY}/decisions.md` } });
    expect(noMemory.removed).toEqual([]);
  });

  it('tidy deletes a draft snapshot 14 days after its draft was sent or deleted, and a candidate of the learn loop after 30 days', async () => {
    const older = `${HOME}/learn/snapshots/2026-11-01T07-50-00Z`;
    const newer = `${HOME}/learn/snapshots/2026-11-17T07-50-00Z`;
    const shot = (closedAt?: string): string => JSON.stringify({ id: 'AAMk-1', subject: 'Re: Booking', closedAt });
    const candidates = ['| 2026-10-18 | Mail draft | Shorter greeting | Hi -> Hello | 2 |', '| 2026-10-19 | Plan row | No FYI rows | - | 1 |', '| soon | Plan row | Bad | - | 1 |'];
    const head = '| Date | Output | Pattern | Example | Count |';
    const seed: FilesFakeSeed = {
      entries: { [`${HOME}/learn/snapshots`]: [folder('2026-11-01T07-50-00Z'), folder('2026-11-17T07-50-00Z'), entry('notes.md')] },
      folders: { [older]: ['aa.json', 'aa.json.bak', 'bb.json', 'moves.json', 'meta.json'], [newer]: ['cc.json', 'dd.json'] },
      texts: {
        [`${older}/aa.json`]: shot('2026-11-03T08:00:00.000Z'),
        [`${older}/aa.json.bak`]: shot('2026-11-03T08:00:00.000Z'),
        [`${older}/bb.json`]: shot('2026-11-04T08:00:00.000Z'),
        [`${older}/meta.json`]: JSON.stringify({ signature: 'Owner Name', closedAt: '2026-01-01T00:00:00.000Z' }),
        [`${newer}/cc.json`]: shot(),
        [`${newer}/dd.json`]: 'not json',
        [`${HOME}/learn/candidates.md`]: table('Candidates', head, candidates),
      },
    };

    const { result, removed, written } = await run(seed);

    expect(result).toEqual(
      summary({
        deleted: ['learn/snapshots/2026-11-01T07-50-00Z/aa.json'],
        unreadRows: [{ file: 'learn/candidates.md', row: '| soon | Plan row | Bad | - | 1 |' }],
        expiredRows: [{ file: 'learn/candidates.md', rows: 1 }],
      })
    );
    expect(removed).toEqual([`${older}/aa.json`]);
    expect(written).toEqual({ [`${HOME}/learn/candidates.md`]: table('Candidates', head, candidates.slice(1)) });
  });

  it('when the snapshot folder cannot be listed, or the candidates file cannot be read or written, tidy stops with the file error', async () => {
    const candidates = `${HOME}/learn/candidates.md`;
    const old = '| Date | Output | Pattern | Example | Count |\n|:---|:---|:---|:---|:---|\n| 2026-10-01 | Plan row | No FYI rows | - | 1 |\n';

    const noFolder = await run({ entries: { [`${HOME}/learn/snapshots`]: [] }, failEntriesAt: [`${HOME}/learn/snapshots`] });

    expect(noFolder.result).toEqual(learnStopped('read-failed', `cannot list ${HOME}/learn/snapshots`));

    const noRead = await run({ texts: { [candidates]: old }, failReadAt: [candidates] });

    expect(noRead.result).toEqual(learnStopped('read-failed', `cannot read ${candidates}`));

    const noWrite = await run({ texts: { [candidates]: old }, failWriteAt: [candidates] });

    expect(noWrite.result).toEqual(learnStopped('write-failed', `cannot write ${candidates}`));
    expect(noWrite.removed).toEqual([]);
  });

  it('tidy keeps in the write log only the lines after the cursor, and with no cursor it keeps them all', async () => {
    const log = [
      JSON.stringify({ at: '2026-11-15T09:00:00Z', kind: 'mail-moved', key: '<a1@mail>' }),
      JSON.stringify({ at: '2026-11-17T09:00:00Z', kind: 'draft-created', key: '<d1@mail>' }),
      JSON.stringify({ at: '2026-11-17T10:00:00Z', kind: 'mail-moved', key: '<d2@mail>' }),
      JSON.stringify({ at: '2026-11-16T08:00:00.000Z', kind: 'task-added', path: 'To Do/Tasks/Call.md' }),
      'not a write line',
      '',
    ].join('\n');
    const state = JSON.stringify({ cursor: '2026-11-16T08:00:00.000Z', snapshot: 'state/messages-2026-11-16T08-00-00Z.jsonl' });

    const { result, written } = await run({ texts: { [`${HOME}/state.json`]: state, [`${HOME}/writes.jsonl`]: log } });

    expect(result).toEqual(summary({ expiredRows: [{ file: 'writes.jsonl', rows: 3 }] }));
    const newer = [
      { at: '2026-11-17T09:00:00Z', kind: 'draft-created', key: '<d1@mail>' },
      { at: '2026-11-17T10:00:00Z', kind: 'mail-moved', key: '<d2@mail>' },
    ];
    expect(written).toEqual({ [`${HOME}/writes.jsonl`]: newer.map((line) => `${JSON.stringify(line)}\n`).join('') });

    const nothingOld = await run({ texts: { [`${HOME}/state.json`]: state, [`${HOME}/writes.jsonl`]: newer.map((line) => `${JSON.stringify(line)}\n`).join('') } });

    expect(nothingOld.result).toEqual(summary({}));
    expect(nothingOld.written).toEqual({});

    const blocked = await run({ texts: { [`${HOME}/state.json`]: state, [`${HOME}/writes.jsonl`]: log }, failWriteAt: [`${HOME}/writes.jsonl`] });

    expect(blocked.result).toEqual({ ok: false, error: { step: 'tidyLog', cause: 'write-failed', message: `cannot write ${HOME}/writes.jsonl` } });

    const noCursor = await run({ texts: { [`${HOME}/writes.jsonl`]: log } });

    expect(noCursor.written).toEqual({});
  });

  it('tidy deletes each context file that changed more than 90 days ago, keeps the younger ones and each item that is not a .md file, and archives nothing', async () => {
    const context = `${HOME}/context`;
    const seed: FilesFakeSeed = {
      entries: {
        [context]: [
          entry('old.md', '2026-08-20T07:59:59.999Z'),
          entry('ninety-days.md', '2026-08-20T08:00:00.000Z'),
          entry('written-again.md', '2026-11-17T08:00:00.000Z'),
          entry('notes.txt', '2026-01-01T00:00:00.000Z'),
          folder('old-folder.md', '2026-01-01T00:00:00.000Z'),
        ],
      },
    };

    const tidied = await run(seed);

    expect(tidied.result).toEqual(summary({ deleted: ['context/old.md'] }));
    expect([tidied.removed, tidied.written]).toEqual([[`${context}/old.md`], {}]);
    const withArchives = await run(seed, [], true);
    const noFolder = await run({});
    const noList = await run({ entries: seed.entries, failEntriesAt: [context] });

    expect(withArchives.result).toEqual(summary({ deleted: ['context/old.md'] }));
    expect(noFolder.result).toEqual(summary({}));
    expect(noList.result).toEqual(stopped('read-failed', `cannot list ${context}`));
  });

  it('tidy deletes a snapshot folder older than 60 days, also when its drafts were never sent or deleted', async () => {
    const seed: FilesFakeSeed = {
      entries: { [`${HOME}/learn/snapshots`]: [folder('2026-09-17T07-50-00Z'), folder('2026-09-19T08-00-00Z')] },
      folders: { [`${HOME}/learn/snapshots/2026-09-17T07-50-00Z`]: ['aa.json'], [`${HOME}/learn/snapshots/2026-09-19T08-00-00Z`]: ['bb.json'] },
      texts: {
        [`${HOME}/learn/snapshots/2026-09-17T07-50-00Z/aa.json`]: JSON.stringify({ id: 'AAMk-1' }),
        [`${HOME}/learn/snapshots/2026-09-19T08-00-00Z/bb.json`]: JSON.stringify({ id: 'AAMk-2' }),
      },
    };

    const { result, removed } = await run(seed);

    expect(result).toEqual(summary({ deleted: ['learn/snapshots/2026-09-17T07-50-00Z'] }));
    expect(removed).toEqual([`${HOME}/learn/snapshots/2026-09-17T07-50-00Z`]);
  });

  it('tidy deletes each write batch that changed more than 30 days ago, the time of its undo, and keeps the younger ones', async () => {
    const writes = `${HOME}/writes`;
    const batches = [entry('old.json', '2026-10-19T07:59:59.999Z'), entry('thirty-days.json', '2026-10-19T08:00:00.000Z'), entry('new.json')];
    const others = [entry('notes.txt', '2026-01-01T00:00:00.000Z'), folder('old-folder.json', '2026-01-01T00:00:00.000Z')];

    const { result, removed } = await run({ entries: { [writes]: [...batches, ...others] } });

    expect(result).toEqual(summary({ deleted: ['writes/old.json'] }));
    expect(removed).toEqual([`${writes}/old.json`]);
  });
});
