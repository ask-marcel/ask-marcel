import { describe, expect, it } from 'bun:test';
import { plainReason } from '../domain/plain-reason.ts';
import { ok } from '../domain/result.ts';
import type { FilesFake } from '../test-helpers/files-fake.ts';
import { createProcessesFake } from '../test-helpers/processes-fake.ts';
import { createStoreFake } from '../test-helpers/store-fake.ts';
import { createStoreSetup } from './store-setup.ts';
import { ASKED, checked, chosenText, collectOn, deps, diskOf, NEXT, setupOf, STORE } from '../test-helpers/first-copy-world.ts';

// A set-up that asked for a name that Microsoft 365 does not have: its output says so at once.
const NOT_FOUND = 'Ask Marcel did not find it. Look at the name, then ask for it again.';
const STOPPED = 'the set-up of the copy stopped before it began. It must start again.';
const BUSY = 'Microsoft is busy. Ask Marcel tries again by itself.';

const answered = (exitCode: number, output: string): ReturnType<typeof ok<{ exitCode: number; output: string }>> => ok({ exitCode, output });
const commandOf = (flags: ReadonlyArray<string>): string => `ask-marcel-office-sync --out ${STORE} --keep-runs 30 --since-days 3 --yes ${flags.join(' ')}`;
type Row = { readonly source: string; readonly reason: string };
const missingAfter = async (files: FilesFake, flags: ReadonlyArray<string>, exitCode: number, output: string): Promise<ReadonlyArray<Row> | undefined> => {
  const summary = await setupOf(files, { [commandOf(flags)]: answered(exitCode, output) }).wait({ sinceDays: 3 }, flags);
  return summary.ok ? summary.value.notCopied : undefined;
};
const withCalendar = (): FilesFake => diskOf({ folders: ['Calendar'], chosen: chosenText({}) });

describe('a name that the sync tool did not find', () => {
  it.each([
    ['--team', 'Gardn', 'Gardn', 'findTeam: no team you belong to is Gardn. To choose from a list of the names, run it with no source flag.'],
    ['--group-id', 'g-1', 'one group inbox', 'findGroup: no group you belong to is g-1'],
    ['--todo-list', 'Hoem', 'Hoem', 'findTodoList: no To Do list of yours is Hoem'],
    ['--notebook', 'Nots', 'Nots', 'findNotebook: no notebook you can read is Nots'],
    ['--plan', 'Lanch', 'Lanch', 'findPlan: no plan you can read is Lanch'],
    ['--lists', 'Prics', 'Prics', 'findListsSite: no site you can read is Prics'],
    ['--chat', 'c-1', 'one chat', 'findChat: no chat of yours is named c-1'],
  ])('%s: the set-up and `check` say it at once', async (flag, value, source, failure) => {
    const files = withCalendar();

    const missing = await missingAfter(files, [flag, value], 1, `looking\nfailed at ${failure}\n`);

    expect(missing).toEqual([{ source, reason: NOT_FOUND }]);
    const later = await checked(files);
    expect(later?.notCopied).toEqual([{ source, reason: NOT_FOUND }]);
  });

  it('a wrong name holds no other source of the same set-up: each one has a run of its own, after the ones with no name', async () => {
    const files = diskOf({ folders: ['Mailbox', 'Calendar'], chosen: chosenText({}) });
    const processes = createProcessesFake({ [commandOf(['--team', 'Gardn'])]: answered(1, 'failed at findTeam: no team you belong to is Gardn') });

    const summary = await createStoreSetup({ ...deps(files, processes), reader: createStoreFake({}), pid: 100, self: ['ask-marcel'] }).wait({ sinceDays: 3 }, [
      '--team',
      'Gardn',
      '--mailbox',
      '--plan',
      'Lunch',
      '--calendar',
    ]);

    expect(processes.started.map(({ command }) => command.join(' '))).toEqual(
      [
        ['--mailbox', '--calendar'],
        ['--team', 'Gardn'],
        ['--plan', 'Lunch'],
      ].map((flags) => commandOf(flags))
    );
    expect(summary).toMatchObject({ ok: true, value: { ok: false, notCopied: [{ source: 'Gardn', reason: NOT_FOUND }] } });
  });

  it('another failure of a run that asked for one source gives its own reason; with more sources, nobody knows whose it is', async () => {
    const flags = ['--site-url', 'https://example.test/sites/Offers'];
    const gone = await missingAfter(withCalendar(), flags, 1, 'failed at siteAt: itemNotFound (HTTP 404)');
    const busy = await missingAfter(withCalendar(), flags, 1, 'failed at siteAt: HTTP 429');
    const both = await missingAfter(withCalendar(), ['--notebooks', 'all', '--plans', 'all'], 1, 'failed at listNotebooks: HTTP 429');

    expect(gone?.map(({ reason }) => reason)).toEqual(['Microsoft does not find it any more. It was perhaps moved or deleted.']);
    expect(busy?.map(({ reason }) => reason)).toEqual([BUSY]);
    expect(both?.map(({ reason }) => reason)).toEqual([NEXT, NEXT]);
  });

  it('only a text that starts with a name that is not there says so', () => {
    expect(plainReason('failed to ask (HTTP 403): no team you belong to is Garden')).not.toBe(NOT_FOUND);
    expect(plainReason('no plan came for this day')).not.toBe(NOT_FOUND);
    expect(plainReason('no team you belong to is access denied')).toBe(NOT_FOUND);
  });

  it('a chat name that fits more than one chat says so, also in a set-up that brought nothing else', async () => {
    const failure = 'failed at findChat: Sam names 2 chats, give more of the name or the id: Sam and Lee (19:a), access denied (19:b)';
    const reason = 'More than one chat has this name. Give more of the name, then ask for it again.';

    expect(await missingAfter(withCalendar(), ['--chat', 'Sam'], 1, failure)).toEqual([{ source: 'one chat', reason }]);
    expect(await missingAfter(diskOf({}), ['--chat', 'Sam'], 1, failure)).toEqual([{ source: 'one chat', reason }]);
  });

  it('a second set-up gives the reason of now, and one that the store refused keeps the one of before', async () => {
    const files = withCalendar();
    const flags = ['--team', 'Garden'];
    await missingAfter(files, flags, 1, 'failed at findTeam: no team you belong to is Garden');

    const held = await missingAfter(files, flags, 4, 'the store is held');
    const busy = await missingAfter(files, flags, 1, 'failed at listTeams: HTTP 429');
    const misused = await missingAfter(files, flags, 2, 'unknown flag --team\nthe help');

    expect([held, busy, misused].map((rows) => rows?.map(({ reason }) => reason))).toEqual([[NOT_FOUND], [BUSY], [NEXT]]);
    expect(files.written[ASKED]).not.toContain('"why"');
  });

  it('the next collect asks one time more, and then nobody waits for it', async () => {
    const files = withCalendar();
    await missingAfter(files, ['--team', 'Gardn'], 1, 'failed at findTeam: no team you belong to is Gardn');

    await collectOn(files);

    const later = await checked(files);
    expect(later?.notCopied).toBeUndefined();
  });

  it('with no copy at all a wrong name says so, and for another reason the set-up must start again', async () => {
    const wrong = await missingAfter(diskOf({}), ['--team', 'Gardn'], 1, 'failed at findTeam: no team you belong to is Gardn');
    const busy = await missingAfter(diskOf({}), ['--team', 'Garden'], 1, 'failed at listTeams: HTTP 429');

    expect(wrong).toEqual([{ source: 'Gardn', reason: NOT_FOUND }]);
    expect(busy).toEqual([{ source: 'Garden', reason: STOPPED }]);
  });

  it('a reason in the file that is damaged is none', async () => {
    const texts = { [ASKED]: JSON.stringify({ waiting: [['--team', 'Garden']], settled: 'x', why: { '--team Garden': 7 } }) };

    const read = await checked(diskOf({ folders: ['Calendar'], chosen: chosenText({}), texts }));

    expect(read?.notCopied).toEqual([{ source: 'Garden', reason: NEXT }]);
  });
});
