import { describe, expect, it } from 'bun:test';
import type { IndexedMessage } from '../domain/message-index.ts';
import type { LateWorld, Ran, Written } from '../test-helpers/late-world.ts';
import { chosenOf, createLateWorld } from '../test-helpers/late-world.ts';

// A mail of 1 December came with a file that Microsoft, or the disk, refused on that day. The run of that day told the mail. When the
// file comes on the next day, its mail is no news any more, so the file has to be news itself.
const THREAD = 'Mailbox/threads/2026-12/offer';
const MAIL: IndexedMessage = {
  key: '<offer@mail>',
  messageId: 'AAMk-offer',
  utc: '2026-12-01T06:00:00Z',
  direction: 'received',
  from: 'Sender One',
  subject: 'Offer',
  folder: 'Inbox',
  flag: '',
  categories: [],
  importance: 'normal',
  note: 'threads/2026-12/offer/offer.md',
  to: [],
  position: '1/1',
};

const cardAt = (path: string, name: string): Written => ({
  path: `${THREAD}/${path}.md`,
  text: `---\nattachment_of: "t"\nmessage_id: "AAMk-offer"\nfilename: "${name}"\nreceived: "2026-12-01T06:00:00Z"\n---\n\n# ${name}\n`,
  row: null,
});
const card = (name: string): Written => cardAt(`_attachments/${name}`, name);
const rowOf = (item: string, more: Readonly<Record<string, unknown>> = {}): string =>
  JSON.stringify({ version: 1, source_kind: 'mailbox', source: 'Mailbox', list: 'failed', place: MAIL.note, day: null, item, message: 'transient: no answer', ...more });

// What an update leaves about its problems. The collect of each run starts some seconds after 08:00.
const problems = (at: string, rows: ReadonlyArray<string>): ReadonlyArray<Written> => [
  { path: '.last-update.json', text: JSON.stringify({ at }), row: null },
  ...(rows.length === 0 ? [] : [{ path: `_runs/${at.replaceAll(':', '-')}/problems.jsonl`, text: `${rows.join('\n')}\n`, row: null }]),
];
const [DAY_1, DAY_2, DAY_3] = ['2026-12-01T08:00:05.000Z', '2026-12-02T08:00:05.000Z', '2026-12-03T08:00:05.000Z'];
const BUDGET = card('Budget.xlsx');

// The first run is the baseline, on 30 November. The mail comes on 1 December, and its files fail.
const worldWith = async (failed: ReadonlyArray<string>, isClosed = true): Promise<LateWorld> => {
  const world = createLateWorld();
  await world.sync('2026-11-30T07:00:00.000Z', { chosen: chosenOf([]), mails: [], notes: [{ path: 'Calendar/2026-11-30/a.md', row: {} }] });
  await world.run('2026-11-30');
  await world.run('2026-12-01', { mails: [MAIL], notes: [BUDGET, card('Logo.png'), ...problems(DAY_1, failed)] }, isClosed);
  return world;
};
const nextDay = async (failed: ReadonlyArray<string>, notes: ReadonlyArray<Written>, still: ReadonlyArray<string> = []): Promise<Ran> => {
  const world = await worldWith(failed);
  return world.run('2026-12-02', { notes: [...notes, ...problems(DAY_2, still)] });
};
const newsOf = async (...run: Parameters<typeof nextDay>): Promise<ReadonlyArray<string>> => {
  const { paths } = await nextDay(...run);
  return paths;
};

describe('a file of an older mail that comes late', () => {
  it('is news one time, with the reason, and the run makes a plan for it', async () => {
    const world = await worldWith([rowOf('Budget.xlsx')]);
    const second = await world.run('2026-12-02', { notes: [BUDGET, ...problems(DAY_2, [])] });
    const third = await world.run('2026-12-03', { notes: [BUDGET, ...problems(DAY_3, [])] });

    expect([second.paths, second.summary.news, second.summary.nothingNew]).toEqual([[BUDGET.path], 1, false]);
    expect(second.digest).toContain(`changed file: ${BUDGET.path} (file of an older mail: an earlier run could not read it, and now it is in the copy)`);
    expect(second.digest).not.toContain('copied again');
    expect(second.changes).toMatchObject([{ source: 'file', group: 'news', kind: 'changed', cameLate: true }]);
    expect([third.paths, third.summary.nothingNew]).toEqual([[], true]);
  });

  it('is found by the name that the mail gives, when the copy had to change it, and also when it is a linked file', async () => {
    const cut = cardAt('_attachments/Budget (2).xlsx', 'Budget.xlsx');
    const linked = { path: `${THREAD}/_linked/Plan 2.docx.md`, text: '---\nlinked_from: "t"\ntitle: Plan: 2.docx\n---\n', row: null };
    const bare = { path: `${THREAD}/_linked/Notes.docx.md`, text: 'The text only.', row: null };
    const failed = [rowOf('Budget.xlsx'), rowOf('Plan: 2.docx', { list: 'no-access' }), rowOf('Notes.docx', { list: 'given-up' })];

    expect(new Set(await newsOf(failed, [cut, linked, bare]))).toEqual(new Set([cut.path, linked.path, bare.path]));
  });

  it('is found by a name with quotes in it, and by one that the front matter puts in quotes', async () => {
    const names = ['The "plan"', '"Big" plan', 'Offer 7'];
    const titles = ['The "plan"', '"Big" plan', '"Offer 7"'];
    const cards = titles.map((title, at) => ({ path: `${THREAD}/_linked/${at}.md`, text: `---\ntitle: ${title}\n---\n`, row: null }));

    expect(
      await newsOf(
        names.map((name) => rowOf(name)),
        cards
      )
    ).toHaveLength(3);
  });

  it('is news also when the run before it stayed open', async () => {
    const world = await worldWith([rowOf('Budget.xlsx')], false);
    const { paths } = await world.run('2026-12-02', { notes: [BUDGET, ...problems(DAY_2, [])] });

    expect(new Set(paths)).toEqual(new Set([MAIL.key, BUDGET.path]));
  });
});

describe('a card of a mail that is no news', () => {
  it('its file is still missing, or it was never missing', async () => {
    expect(await newsOf([rowOf('Budget.xlsx')], [BUDGET], [rowOf('Budget.xlsx')])).toEqual([]);
    expect(await newsOf([rowOf('Budget.xlsx')], [card('Logo.png')])).toEqual([]);
    expect(await newsOf([], [BUDGET])).toEqual([]);
  });

  it('the update did not write the card, although the last problem file does not name the file any more', async () => {
    expect(await newsOf([rowOf('Budget.xlsx')], [])).toEqual([]);
  });

  it('the missing file was one of another mail, of another source, or in a row of another version', async () => {
    const others = [{ place: 'threads/2026-12/other/other.md' }, { source_kind: 'group' }, { version: 2 }, { place: null }, { item: 7 }];
    for (const more of others) expect([more, await newsOf([rowOf('Budget.xlsx', more)], [BUDGET])]).toEqual([more, []]);
  });

  it('nothing tells what the last update missed', async () => {
    const world = await worldWith([rowOf('Budget.xlsx')]);
    const unwritten = { path: '.last-update.json', text: JSON.stringify({ at: DAY_2, problems: 'unwritten' }), row: null };
    const { paths } = await world.run('2026-12-02', { notes: [BUDGET, unwritten] });

    expect(paths).toEqual([]);
  });

  it('the note is no card of a mail, or only another line of it has the name', async () => {
    const text = '---\nfilename: "Budget.xlsx"\n---\n';
    const others = [`_archive/2026-12-02/${BUDGET.path}`, `${BUDGET.path}.png`];
    for (const path of others) expect([path, await newsOf([rowOf('Budget.xlsx')], [{ path, text, row: null }])]).toEqual([path, []]);
    const otherLine = { path: `${THREAD}/_attachments/a.md`, text: '---\nold_filename: Budget.xlsx\n---\n', row: null };
    expect(await newsOf([rowOf('Budget.xlsx')], [otherLine])).toEqual([]);
  });

  it('the thread note itself is never news here', async () => {
    expect(await newsOf([rowOf('offer')], [{ path: `${THREAD}/offer.md`, text: '# Offer', row: null }])).toEqual([]);
  });
});
