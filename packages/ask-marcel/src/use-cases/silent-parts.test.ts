import { describe, expect, it } from 'bun:test';
import { failedLines, isPlanBehind, withFailedSources } from '../domain/failed-source.ts';
import { createFilesFake } from '../test-helpers/files-fake.ts';
import { failedSources, failedStateAt, keepTold } from './failed-sources.ts';
import type { FolderEntry } from './ports/files.ts';

// The parts that ask-marcel-office-sync 0.4.0 names besides a library, a channel and a chat. The words are the ones of its
// `sync-mailbox.ts`, `mail-folder-tree.ts`, `lost-mail.ts`, `sync-calendar.ts` and `sync-chats.ts`.
const [HOME, STORE] = ['work/.marcel', 'work/.marcel/store'];
const TIMES = ['2026-12-01T07:00:00.000Z', '2026-12-01T08:00:00.000Z', '2026-12-01T09:00:00.000Z', '2026-12-01T10:00:00.000Z'] as const;
const BUSY = 'HTTP 429: over the limit';
const NEW_MAIL = 'its new mail was not read, and the next run asks again: ';
const CUT = 'Teams said that there are more chats, and gave no way to ask for them. A chat that is not in its list was not read. Each run asks again';

const row = (kind: string, source: string, item: string, message: string): string =>
  JSON.stringify({ version: 1, source_kind: kind, source, list: 'failed', place: null, day: null, item, kind: 'unknown', message, message_id: null, url: null });
const folder = (name: string): string => row('mailbox', 'Mailbox', `folder ${name}`, `${NEW_MAIL}${BUSY}`);

const entry = (name: string): FolderEntry => ({ name, isFolder: true, modifiedAt: TIMES[0] });
const KEPT: Readonly<Record<string, object>> = {
  Mailbox: { source: { kind: 'mailbox', name: 'Mailbox' } },
  Calendar: { source: { kind: 'calendar', name: 'Calendar' } },
  Chats: { source: { kind: 'chats', name: 'Chats' }, chats: { a: { name: 'Budget' }, b: { name: 'Lunch' } } },
};

type Told = { readonly lines: ReadonlyArray<string>; readonly digest: string; readonly isPlanDue: boolean };

// A store with a mailbox, a calendar and chats. Each call is one full update, and the plan when it is due.
const newStore = (): ((rows: ReadonlyArray<string>, kept?: ReadonlyArray<string>) => Promise<Told>) => {
  const folders: Record<string, ReadonlyArray<FolderEntry>> = {};
  const files = createFilesFake({ entries: folders });
  let update = 0;
  return async (rows, kept = Object.keys(KEPT)) => {
    const at = TIMES[update] ?? '';
    update += 1;
    folders[STORE] = kept.map((name) => entry(name));
    for (const name of kept) await files.writeText(`${STORE}/${name}/.sync-state.json`, JSON.stringify(KEPT[name]));
    await files.writeText(`${STORE}/.last-update.json`, JSON.stringify({ at }));
    if (rows.length > 0) await files.writeText(`${STORE}/_runs/${at.replaceAll(':', '-')}/problems.jsonl`, rows.join('\n'));
    const state = await failedSources(files, HOME, STORE, { startedAt: at, cursor: TIMES[0] });
    if (state === undefined) throw new Error('no state');
    const isPlanDue = isPlanBehind(state, new Date(at));
    if (isPlanDue) await keepTold(files, HOME, state, new Date(at));
    return { lines: failedLines((await failedStateAt(files, HOME)) ?? { sources: [] }, 'UTC'), digest: withFailedSources('# T\n\nend', state, new Date(at), false), isPlanDue };
  };
};

const told = async (...rows: ReadonlyArray<string>): Promise<Told> => {
  const run = newStore();
  await run([]);
  return run(rows);
};

const SINCE = 'since 2026-12-01 08:00. Reason: Microsoft is busy. Ask Marcel tries again by itself.';

describe('a part of a source that is no library, channel or chat', () => {
  it.each([
    ['a mail folder', folder('Projects'), 'Mailbox, folder Projects'],
    [
      'the folders inside a mail folder',
      row('mailbox', 'Mailbox', 'folder Projects', `the folders inside it were not listed, and the next run asks again: ${BUSY}`),
      'Mailbox, folders inside Projects',
    ],
    [
      'the search for old mail',
      row('mailbox', 'Mailbox', 'the search for mail that is missing, folder Projects', `it stopped, and the next run goes on from there: ${BUSY}`),
      'Mailbox, the search for mail that is missing, folder Projects',
    ],
    ['the meetings', row('calendar', 'Calendar', '_agenda.jsonl', BUSY), 'Calendar, the list of your meetings'],
    ['a part that this version does not know', row('plan', 'Budget', 'Red', `its colours could not be read: ${BUSY}`), 'Budget, part Red'],
    ['such a part with the name of its source', row('plan', 'Budget', 'Budget', `the rules of it were not read: ${BUSY}`), 'Budget, part of it'],
  ])('makes the plan and has its line in it: %s', async (_, failed, name) => {
    const { lines, isPlanDue, digest } = await told(failed);

    expect([lines, isPlanDue]).toEqual([[`- **Not updated: ${name}**, ${SINCE}`], true]);
    expect(digest).toContain(`- ${name} is not updated, since ${TIMES[1]}. Reason: ${BUSY}`);
  });

  it('has a line for each folder, and never one for the whole mailbox', async () => {
    const { lines } = await told(folder('Projects'), folder('Garden'));

    expect(lines).toEqual([`- **Not updated: Mailbox, folder Projects**, ${SINCE}`, `- **Not updated: Mailbox, folder Garden**, ${SINCE}`]);
  });

  it.each([
    ['a mail folder', folder('Projects')],
    ['the folders inside a mail folder', row('mailbox', 'Mailbox', 'folder Projects', `the folders inside it were not listed, and the next run asks again: ${BUSY}`)],
    ['the search for old mail', row('mailbox', 'Mailbox', 'the search for mail that is missing, folder Projects', `it stopped, and the next run goes on from there: ${BUSY}`)],
    ['the meetings', row('calendar', 'Calendar', '_agenda.jsonl', BUSY)],
    ['a part that this version does not know', row('plan', 'Budget', 'Red', `its colours could not be read: ${BUSY}`)],
    ['such a part with the name of its source', row('plan', 'Budget', 'Budget', `the rules of it were not read: ${BUSY}`)],
  ])('is not said to work again while its whole source fails: %s', async (_, failed) => {
    const run = newStore();
    await run([]);
    await run([failed]);
    const { source_kind: kind, source } = JSON.parse(failed) as { readonly source_kind: string; readonly source: string };

    const whole = await run([row(kind, source, source, `failed at list: ${BUSY}`)]);
    const again = await run([]);

    expect([whole.digest.includes('any more'), whole.lines]).toEqual([false, [`- **Not updated: ${source}**, ${SINCE.replace('08:00', '09:00')}`]]);
    expect([again.digest.includes(`- ${source} does not fail any more.`), again.lines]).toEqual([true, []]);
  });

  it('is said to work again by its own name', async () => {
    const run = newStore();
    await run([]);
    await run([folder('Projects'), folder('Garden')]);

    const { digest } = await run([folder('Garden')]);

    expect(digest).toContain('- Mailbox, folder Projects does not fail any more.');
  });

  it('is not said to work again when the owner stopped the copy of the mailbox', async () => {
    const run = newStore();
    await run([]);
    await run([folder('Projects')]);

    const { digest } = await run([], ['Calendar', 'Chats']);

    expect(digest).not.toContain('any more');
  });

  it('stands beside the chats, which are still told as one source when all of them fail', async () => {
    const chat = (name: string): string => row('chats', 'Chats', name, `its messages could not be read: ${BUSY}`);

    const { lines } = await told(chat('Budget'), chat('Lunch'), row('chats', 'Chats', 'Chats', CUT));

    expect(lines[0]).toBe(`- **Not updated: Chats**, ${SINCE}`);
    expect(lines).toHaveLength(2);
  });
});

describe('a list of chats that Teams cuts short', () => {
  it('is told one time with its own words, and is not said to work again', async () => {
    const run = newStore();
    await run([]);

    const [first, next] = [await run([row('chats', 'Chats', 'Chats', CUT)]), await run([])];

    expect([first.lines, first.isPlanDue]).toEqual([
      [
        '- **Not updated: Chats, the chats that Teams does not list**, since 2026-12-01 08:00. Reason: Teams did not give the list of all your chats. A chat that is not in the list is not in your copy.',
      ],
      true,
    ]);
    expect([next.digest.includes('any more'), next.isPlanDue]).toEqual([false, false]);
  });
});

describe('a single item that failed', () => {
  it.each([
    ['the headers of a thread', row('mailbox', 'Mailbox', 'thread Budget', `its headers could not be read: ${BUSY}`)],
    ['the ids of a note', row('notebook', 'Garden', 'Page', `its note did not get its ids: ${BUSY}`)],
    ['the pictures of a card', row('plan', 'Budget', 'Card', `its pictures could not be saved: ${BUSY}`)],
    ['the pictures of a page', row('notebook', 'Garden', 'Page', `the pictures could not be read: ${BUSY}`)],
    ['the replies of a post', row('team', 'Garden', 'General/Post', `its replies could not be read: ${BUSY}`)],
    ['the name of a person', row('plan', 'Budget', 'Card', `the name of a person on this card could not be read: ${BUSY}`)],
    ['the names of the labels', row('plan', 'Budget', 'Budget', `the names of its labels could not be read: ${BUSY}`)],
    ['a file', row('site', 'Garden', 'Budget.xlsx', `the library cannot read this file: ${BUSY}`)],
    ['a cause of Microsoft', row('site', 'Garden', 'Budget.xlsx', 'the server closed: timeout')],
    ['a cause later in the text', row('site', 'Garden', 'Budget.xlsx', `transient: its parts could not be read: ${BUSY}`)],
    ['the agenda file of another source', row('site', 'Garden', '_agenda.jsonl', BUSY)],
    ['another item of the calendar', row('calendar', 'Calendar', 'Offsite', BUSY)],
  ])('has no line: %s', async (_, failed) => {
    const { lines, isPlanDue } = await told(failed);

    expect([lines, isPlanDue]).toEqual([[], false]);
  });
});
