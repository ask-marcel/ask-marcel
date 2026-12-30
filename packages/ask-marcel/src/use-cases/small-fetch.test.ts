import { describe, expect, it } from 'bun:test';
import type { Result } from '../domain/result.ts';
import { err, ok } from '../domain/result.ts';
import { createClockFake } from '../test-helpers/clock-fake.ts';
import { createFilesFake } from '../test-helpers/files-fake.ts';
import type { FilesFake } from '../test-helpers/files-fake.ts';
import { createLoggerFake } from '../test-helpers/logger-fake.ts';
import type { LoggerFake } from '../test-helpers/logger-fake.ts';
import { createProcessesFake } from '../test-helpers/processes-fake.ts';
import type { StartedProcess } from '../test-helpers/processes-fake.ts';
import type { CollectSummary } from './collect.ts';
import { createCollect } from './collect.ts';
import type { ProcessError, ProcessRun } from './ports/processes.ts';

const NOW = '2026-11-17T10:00:00.000Z';
const [HOME, STORE] = ['work/.marcel', 'work/.marcel/store'];
const LAST = `${STORE}/.last-update.json`;
const COMPLETE = `ask-marcel-office-sync update --out ${STORE} --keep-runs 30`;
const SMALL = `${COMPLETE} --only mailbox,calendar,chats,todo --time-limit 8`;

const runFolder = (at: string): string => `${STORE}/_runs/${at.replaceAll(':', '-')}/problems.jsonl`;
const row = (fields: object): string =>
  `${JSON.stringify({ version: 1, source_kind: 'site', source: 'Contoso', list: 'failed', place: null, day: null, item: 'plan.docx', message: 'busy', message_id: null, url: null, ...fields })}\n`;
const chatsFail = row({ source_kind: 'chats', source: 'Chats', item: 'Chats', message: 'failed at listChats: Forbidden' });

type Setting = {
  // The start of the last complete update, and the problems that it had.
  readonly at?: string;
  readonly before?: string;
  readonly last?: object;
  readonly texts?: Readonly<Record<string, string>>;
  // What the small fetch ends with, the start that it writes down, and its problems.
  readonly end?: Result<ProcessRun, ProcessError>;
  readonly ranAt?: string | null;
  readonly problems?: string;
  readonly isComplete?: boolean;
  readonly isBackground?: boolean;
  // A file that cannot be read, and the start of an update of another program that runs after the small fetch.
  readonly shut?: string;
  readonly otherSince?: string;
};
type Ran = {
  readonly summary: CollectSummary;
  readonly commands: ReadonlyArray<string>;
  readonly started: ReadonlyArray<StartedProcess>;
  readonly files: FilesFake;
  readonly logger: LoggerFake;
};

const AT = '2026-11-17T08:30:00.000Z';
const RAN_AT = '2026-11-17T10:00:05.000Z';

const diskOf = ({ at = AT, before, last = {}, texts = {}, shut }: Setting): FilesFake =>
  createFilesFake({
    ...(shut !== undefined && { failReadAt: [shut] }),
    entries: { [STORE]: [{ name: 'Mailbox', isFolder: true, modifiedAt: NOW }] },
    texts: { [LAST]: JSON.stringify({ at, last_run: at, ...last }), ...(before !== undefined && { [runFolder(at)]: before }), ...texts },
  });

const collectAfter = async (setting: Setting = {}): Promise<Ran> => {
  const { at = AT, last = {}, end = ok({ exitCode: 0, output: '' }), ranAt = RAN_AT, problems, isComplete, otherSince } = setting;
  const files = diskOf(setting);
  const fake = createProcessesFake({ [SMALL]: end }, { running: [77] });
  const processes = {
    ...fake,
    run: async (...asked: Parameters<typeof fake.run>) => {
      const isSmall = asked[0].includes('--only');
      if (!isSmall) await files.writeText(LAST, JSON.stringify({ at: RAN_AT, last_run: RAN_AT }));
      if (ranAt !== null && isSmall) {
        await files.writeText(LAST, JSON.stringify({ at, ...last, last_run: ranAt }));
        if (problems !== undefined) await files.writeText(runFolder(ranAt), problems);
      }
      if (otherSince !== undefined) await files.writeText(`${STORE}/.sync.lock`, JSON.stringify({ pid: 77, started: otherSince }));
      return fake.run(...asked);
    },
  };
  const logger = createLoggerFake();
  const collect = createCollect({
    files,
    processes,
    clock: createClockFake(NOW, 2),
    logger,
    store: STORE,
    workspace: 'work',
    marker: `${HOME}/store-sync.json`,
    home: HOME,
    ...(isComplete !== undefined && { isComplete }),
    ...(setting.isBackground !== undefined && { isBackground: setting.isBackground }),
  });
  const summary = await collect([]);
  if (!summary.ok) throw new Error(summary.error.message);
  return { summary: summary.value, commands: fake.started.map(({ command }) => command.join(' ')), started: fake.started, files, logger };
};

const commandsAfter = async (setting: Setting): Promise<ReadonlyArray<string>> => {
  const { commands } = await collectAfter(setting);
  return commands;
};
// The owner asked for a team that is not in the store yet. `refused`: the days on which Microsoft refused it.
const missingTeam = (refused: ReadonlyArray<string>): Setting => ({
  texts: { [`${STORE}/.chosen-sources.json`]: JSON.stringify({ version: 1, sources: [{ kind: 'team', name: 'Northwind', refused }] }) },
});
// The zone of the profile is Paris, and the store keeps `kept`.
const zoneOf = (kept: string): Setting => ({
  texts: { [`${HOME}/memory/profile.md`]: '# Profile\n\n- Time zone: Europe/Paris\n', [`${STORE}/.sync-settings.json`]: JSON.stringify({ timezone: kept }) },
});

describe('a plan soon after a complete update', () => {
  it('asks for mail, calendar, chats and tasks alone, and says from when the rest is', async () => {
    const { summary, started, logger } = await collectAfter();

    expect(started).toEqual([
      {
        command: ['ask-marcel-office-sync', 'update', '--out', STORE, '--keep-runs', '30', '--only', 'mailbox,calendar,chats,todo', '--time-limit', '8'],
        cwd: 'work',
        timeoutMs: 600_000,
      },
    ]);
    expect(summary).toMatchObject({ ok: true, storeBusy: false, restAsOf: AT, sources: [{ source: 'ask-marcel-office-sync', status: 'done', seconds: 4 }] });
    expect(logger.calls).toEqual([{ level: 'info', event: 'collect.done', meta: { ok: true, done: 1, failed: 0, restAsOf: AT } }]);
  });

  it('counts for two and a half hours, and a time in the future does not count', async () => {
    expect(await commandsAfter({ at: '2026-11-17T07:30:00.000Z' })).toEqual([SMALL]);
    expect(await commandsAfter({ at: '2026-11-17T07:29:59.999Z' })).toEqual([COMPLETE]);
    expect(await commandsAfter({ at: NOW })).toEqual([SMALL]);
    expect(await commandsAfter({ at: '2026-11-17T10:00:00.001Z' })).toEqual([COMPLETE]);
  });

  it('is a complete update when the owner wants one, and then says nothing of the rest', async () => {
    const { summary, commands } = await collectAfter({ isComplete: true });

    expect(commands).toEqual([COMPLETE]);
    expect(summary).not.toHaveProperty('restAsOf');
  });

  it('is a complete update with no complete one before it, or one whose problems are not known', async () => {
    expect(await commandsAfter({ last: { at: undefined } })).toEqual([COMPLETE]);
    expect(await commandsAfter({ last: { problems: 'unwritten' } })).toEqual([COMPLETE]);
  });

  it('is a complete update while the first copy misses a source, and not when Microsoft refuses it for good', async () => {
    expect(await commandsAfter(missingTeam([]))).toEqual([COMPLETE]);
    expect(await commandsAfter(missingTeam(['2026-11-10', '2026-11-11', '2026-11-12']))).toEqual([SMALL]);
  });

  it('is a complete update while one of its own sources fails: only that one can say that it works again', async () => {
    expect(await commandsAfter({ before: chatsFail })).toEqual([COMPLETE]);
    const siteFails = row({ item: 'Contoso', message: 'failed at listDrives: Forbidden' });
    expect(await commandsAfter({ before: siteFails })).toEqual([SMALL]);
  });

  it('is a complete update when the store gets another zone, and passes the same zone on', async () => {
    expect(await commandsAfter(zoneOf('Asia/Tokyo'))).toEqual([`${COMPLETE} --timezone Europe/Paris`]);
    expect(await commandsAfter(zoneOf('Europe/Paris'))).toEqual([`${SMALL} --timezone Europe/Paris`]);
  });

  it('is a complete update when the store gets the choice of every To Do list, and the next one is small again', async () => {
    const [record, settings] = [`${HOME}/store-sync.json`, `${STORE}/.sync-settings.json`];
    const sync = {
      pid: 5,
      startedAt: '2026-11-10T08:00:00.000Z',
      window: { sinceDays: 3 },
      sources: ['--todo-lists', 'all'],
      background: false,
      earlier: null,
      end: { endedAt: '2026-11-10T08:10:00.000Z', ok: true, exitCode: 0, lastLine: 'done' },
    };
    const old = { [record]: JSON.stringify(sync), [settings]: '{}' };

    // The store of this test has no To Do list, so each collect asks for them again after its update.
    const [first] = await commandsAfter({ texts: old });
    expect(first).toBe(`${COMPLETE} --todo-lists all`);
    const [next] = await commandsAfter({ texts: { ...old, [`${HOME}/todo-lists.json`]: '{}' } });
    expect(next).toBe(SMALL);
  });

  it('ends for the next plan just before the update of another program that runs now, and not before its own start', async () => {
    const during = await collectAfter({ otherSince: '2026-11-17T10:00:03.000Z' });
    expect(during.summary.endedAt).toBe('2026-11-17T10:00:02.000Z');
    const early = await collectAfter({ otherSince: '2026-11-17T09:59:00.000Z' });
    expect(early.summary.endedAt).toBe(NOW);
  });

  it('keeps the notes that the small fetch wrote again over the words of somebody, before the complete update forgets them', async () => {
    const changed = { count: 2, folders: ['_archive/2026-11-17'] };
    const { commands, files } = await collectAfter({ last: { changed_notes: changed }, end: ok({ exitCode: 1, output: 'no network' }) });

    expect(commands).toEqual([SMALL, COMPLETE]);
    const kept: unknown = JSON.parse(files.written[`${HOME}/changed-notes.json`] ?? '{}');
    expect(kept).toMatchObject({ runs: expect.arrayContaining([{ at: RAN_AT, ...changed }]) });
  });
});

describe('a small fetch that is not enough', () => {
  it('a small fetch that fails, stops or does not start is followed by the complete update', async () => {
    const both = [SMALL, COMPLETE];

    expect(await commandsAfter({ end: ok({ exitCode: 1, output: 'no' }) })).toEqual(both);
    expect(await commandsAfter({ end: ok({ exitCode: 4, output: 'held' }) })).toEqual(both);
    expect(await commandsAfter({ end: err({ kind: 'timed-out', message: 'too long' }) })).toEqual(both);
    const { summary } = await collectAfter({ end: ok({ exitCode: 1, output: 'no' }) });
    expect(summary).not.toHaveProperty('restAsOf');
  });

  it('a new problem brings the complete update, so that the plan names it; one that was there before does not', async () => {
    const some = ok({ exitCode: 3, output: '1 failed' });
    const mail = row({ source_kind: 'mailbox', source: 'Mailbox', item: 'offer.pdf' });

    expect(await commandsAfter({ end: some, problems: mail })).toEqual([SMALL, COMPLETE]);
    expect(await commandsAfter({ end: some, problems: mail, before: mail })).toEqual([SMALL]);
    expect(await commandsAfter({ end: some, problems: chatsFail })).toEqual([SMALL, COMPLETE]);
    const [failed, givenUp] = [mail, mail.replace('"failed"', '"given-up"')];
    expect(await commandsAfter({ end: some, problems: givenUp })).toEqual([SMALL, COMPLETE]);
    expect(await commandsAfter({ end: some, problems: givenUp, before: failed })).toEqual([SMALL]);
  });

  it('a source that fails or is missing brings no complete update in the background before its time, and the next plan still names it', async () => {
    const isBackground = true;
    const some = ok({ exitCode: 3, output: '1 failed' });

    expect(await commandsAfter({ isBackground, before: chatsFail })).toEqual([SMALL]);
    expect(await commandsAfter({ isBackground, ...missingTeam([]) })).toEqual([SMALL]);
    expect(await commandsAfter({ isBackground, end: some, problems: chatsFail })).toEqual([SMALL]);
    // The chats fail since that update in the background, and the last complete one knew nothing of it.
    const since = '2026-11-17T09:30:00.000Z';
    const afterIt = { last: { last_run: since }, texts: { [runFolder(since)]: chatsFail } };
    expect(await commandsAfter({ ...afterIt, end: some, problems: chatsFail })).toEqual([SMALL, COMPLETE]);
    // A small fetch that did not come to its end is no update.
    expect(await commandsAfter({ isBackground, end: ok({ exitCode: 1, output: 'stopped' }) })).toEqual([SMALL, COMPLETE]);
    expect(await commandsAfter({ isBackground, at: '2026-11-17T07:29:59.999Z' })).toEqual([COMPLETE]);
  });

  it('two items with one name are two problems', async () => {
    const some = ok({ exitCode: 3, output: '1 failed' });
    const mail = { source_kind: 'mailbox', source: 'Mailbox', place: 'Offer', day: '2026-11-16', item: 'offer.pdf' };
    const others = [{ source: 'Team mail' }, { place: 'Order' }, { day: '2026-11-17' }, { item: 'order.pdf' }, { source_kind: 'chats' }];

    for (const other of others) expect(await commandsAfter({ end: some, before: row(mail), problems: row({ ...mail, ...other }) })).toEqual([SMALL, COMPLETE]);
  });

  it('a file that the owner may not open is no reason for the complete update: the plan reads it from each update', async () => {
    const shut = row({ source_kind: 'chats', source: 'Chats', list: 'no-access', item: 'budget.xlsx' });

    expect(await commandsAfter({ problems: `${shut}\n` })).toEqual([SMALL]);
  });

  it('a row that the program cannot read is a new problem each time', async () => {
    const strange = row({ version: 2 });

    expect(await commandsAfter({ problems: strange, before: strange })).toEqual([SMALL, COMPLETE]);
  });

  it('without the word of the sync tool on that run, nobody knows its problems', async () => {
    const some = ok({ exitCode: 3, output: '1 failed' });

    // The problem file is there and cannot be read.
    expect(await commandsAfter({ shut: runFolder(RAN_AT) })).toEqual([SMALL, COMPLETE]);
    // No row file though something failed, and a last run that is an older one or none.
    expect(await commandsAfter({ end: some })).toEqual([SMALL, COMPLETE]);
    expect(await commandsAfter({ ranAt: null })).toEqual([SMALL, COMPLETE]);
    expect(await commandsAfter({ ranAt: '2026-11-17T09:59:59.000Z' })).toEqual([SMALL, COMPLETE]);
    expect(await commandsAfter({ ranAt: 'soon' })).toEqual([SMALL, COMPLETE]);
  });
});
