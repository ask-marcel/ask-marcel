import { describe, expect, it } from 'bun:test';
import type { IndexedMessage } from '../domain/message-index.ts';
import type { LateWorld, Ran, Written } from '../test-helpers/late-world.ts';
import { chosenOf, createLateWorld, HOME, STORE } from '../test-helpers/late-world.ts';

// A mail of 1 December came with a file that Microsoft, or the disk, refused on that day. The run of that day told the mail. When the
// file comes on the next day, its mail is no news any more, so the file has to be news itself.
const LIST = `${HOME}/missed-files.json`;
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
// What the update writes while a file is missing: the reason stands in place of the text.
const EMPTY = { ...BUDGET, text: `${BUDGET.text}\nCarried by Sender One on 2026-12-01. transient: no answer\n` };
const REFUSED = 'no access: you cannot open it at the source, ask its owner to share it with you';

// The first run is the baseline, on 30 November. The mail comes on 1 December, and its files fail.
const worldWith = async (failed: ReadonlyArray<string>, isClosed = true): Promise<LateWorld> => {
  const world = createLateWorld();
  await world.sync('2026-11-30T07:00:00.000Z', { chosen: chosenOf([]), mails: [], notes: [{ path: 'Calendar/2026-11-30/a.md', row: {} }] });
  await world.run('2026-11-30');
  await world.run('2026-12-01', { mails: [MAIL], notes: [EMPTY, card('Logo.png'), ...problems(DAY_1, failed)] }, isClosed);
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
    const cut = cardAt('_attachments/Costs (2).xlsx', 'Costs.xlsx');
    const linked = { path: `${THREAD}/_linked/Plan 2.docx.md`, text: '---\nlinked_from: "t"\ntitle: Plan: 2.docx\n---\n', row: null };
    const bare = { path: `${THREAD}/_linked/Notes.docx.md`, text: 'The text only.', row: null };
    const failed = [rowOf('Costs.xlsx'), rowOf('Plan: 2.docx', { list: 'no-access' }), rowOf('Notes.docx', { list: 'given-up' })];

    expect(new Set(await newsOf(failed, [cut, linked, bare]))).toEqual(new Set([cut.path, linked.path, bare.path]));
  });

  it('is found by a name with quotes in it, and by one that the front matter puts in quotes', async () => {
    const names = ['The "plan"', '"Big" plan', 'Offer 7', 'A "b": c'];
    const titles = ['The "plan"', '"Big" plan', '"Offer 7"', String.raw`"A \"b\": c"`];
    const cards = titles.map((title, at) => ({ path: `${THREAD}/_linked/${at}.md`, text: `---\ntitle: ${title}\n---\n`, row: null }));

    expect(
      await newsOf(
        names.map((name) => rowOf(name)),
        cards
      )
    ).toHaveLength(4);
  });

  it('is news when Microsoft refused it on two days, and the second refusal has no word in the copy', async () => {
    const plan = `${THREAD}/_linked/Plan.docx.md`;
    const linked = (line: string): Written => ({
      path: plan,
      text: `---\nlinked_from: "t"\ntitle: Plan.docx\n---\n\n# Plan.docx\n\nPointed at on 2026-12-01.${line}\n`,
      row: null,
    });
    const world = await worldWith([]);
    const refused = await world.run('2026-12-02', { notes: [linked(` ${REFUSED}`), ...problems(DAY_2, [rowOf('Plan.docx', { list: 'no-access' })])] });
    const silent = await world.run('2026-12-03', { notes: problems(DAY_3, []) });
    const open = await world.run('2026-12-04', { notes: [linked('\n\nThe text.'), ...problems('2026-12-04T08:00:05.000Z', [])] });
    const again = await world.run('2026-12-05', { notes: [linked('\n\nThe text.'), ...problems('2026-12-05T08:00:05.000Z', [])] });

    expect([refused.paths, silent.paths, open.paths, again.paths]).toEqual([[], [], [plan], []]);
  });

  it('is news also when the first of two updates brought it', async () => {
    const world = await worldWith([rowOf('Budget.xlsx')]);
    await world.sync('2026-12-01T18:00:00.000Z', { notes: [BUDGET, ...problems('2026-12-01T18:00:00.000Z', [])] });
    const { paths } = await world.run('2026-12-02', { notes: problems(DAY_2, []) });

    expect(paths).toEqual([BUDGET.path]);
  });

  it('is news also when the disk was too full to write down what the last update missed', async () => {
    const world = await worldWith([rowOf('Budget.xlsx')]);
    const unwritten = { path: '.last-update.json', text: JSON.stringify({ at: DAY_2, problems: 'unwritten' }), row: null };
    const { paths } = await world.run('2026-12-02', { notes: [BUDGET, unwritten] });

    expect(paths).toEqual([BUDGET.path]);
  });

  it('is news when it has no text, and the card has a link to the file', async () => {
    const attached = { ...BUDGET, text: `${BUDGET.text}\nCarried on 2026-12-01. The file is [Budget.xlsx](../Budget.xlsx).\n` };
    const kept = { ...BUDGET, text: EMPTY.text.replace('filename', 'original: "Budget.xlsx"\nfilename') };

    expect(await newsOf([rowOf('Budget.xlsx')], [attached])).toEqual([BUDGET.path]);
    expect(await newsOf([rowOf('Budget.xlsx')], [kept])).toEqual([BUDGET.path]);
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

  it('the thread was written again with no file: it is still refused, or it is too large now', async () => {
    const noSender = { ...EMPTY, text: EMPTY.text.replace(' by Sender One', '') };
    const large = { ...EMPTY, text: EMPTY.text.replace('transient: no answer', 'larger than the limit') };

    expect(await newsOf([rowOf('Budget.xlsx')], [EMPTY])).toEqual([]);
    expect(await newsOf([rowOf('Budget.xlsx')], [large])).toEqual([]);
    expect(await newsOf([rowOf('Budget.xlsx')], [noSender])).toEqual([]);
  });

  it('one of two files with the same name is still missing', async () => {
    const second = { ...EMPTY, path: `${THREAD}/_attachments/Budget-2.xlsx.md` };

    expect(await newsOf([rowOf('Budget.xlsx')], [BUDGET, second])).toEqual([]);
  });

  it('its list on the disk is damaged', async () => {
    const world = await worldWith([rowOf('Budget.xlsx')]);
    for (const text of ['{"readTo":"9","files":7}', `{"readTo":"9","files":[null,{"folder":1},{"folder":"a","item":2},{"folder":"${THREAD}","item":2}]}`]) {
      await world.files.writeText(LIST, text);
      const { paths } = await world.run('2026-12-02', { notes: [BUDGET, ...problems(DAY_2, [])] }, false);
      expect([paths, world.files.written[LIST]]).toEqual([[], text]);
    }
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

describe('the list of the missed files', () => {
  it('keeps a file until it came and a closed run told it', async () => {
    const world = await worldWith([rowOf('Budget.xlsx')]);
    const filesIn = (): unknown => JSON.parse(world.files.written[LIST] ?? '{}').files;
    const waiting = filesIn();
    await world.run('2026-12-02', { notes: [BUDGET, ...problems(DAY_2, [])] });
    const told = filesIn();
    await world.run('2026-12-03', { notes: problems(DAY_3, []) });

    const file = { folder: THREAD, item: 'Budget.xlsx' };
    expect([waiting, told, filesIn()]).toEqual([[{ ...file, told: '' }], [{ ...file, told: expect.stringMatching(/^2026-12-01T/) }], []]);
  });

  it('gives the news again after a run that did not close, and no second news after one that did', async () => {
    const world = await worldWith([rowOf('Budget.xlsx')]);
    const open = await world.run('2026-12-02', { notes: [BUDGET, ...problems(DAY_2, [])] }, false);
    const closed = await world.run('2026-12-03', { notes: problems(DAY_3, []) });
    const after = await world.run('2026-12-04', { notes: [BUDGET, ...problems('2026-12-04T08:00:05.000Z', [])] });

    expect([open.paths, closed.paths, after.paths]).toEqual([[BUDGET.path], [BUDGET.path], []]);
  });

  it('starts again for a file that came and is missing again', async () => {
    const world = await worldWith([rowOf('Budget.xlsx')]);
    await world.run('2026-12-02', { notes: [BUDGET, ...problems(DAY_2, [])] });
    const lost = await world.run('2026-12-03', { notes: [EMPTY, ...problems(DAY_3, [rowOf('Budget.xlsx')])] });
    const back = await world.run('2026-12-04', { notes: [BUDGET, ...problems('2026-12-04T08:00:05.000Z', [])] });

    expect([lost.paths, back.paths]).toEqual([[], [BUDGET.path]]);
  });

  it('starts again for a file that an open run told and that is missing again', async () => {
    const world = await worldWith([rowOf('Budget.xlsx')]);
    const open = await world.run('2026-12-02', { notes: [BUDGET, ...problems(DAY_2, [])] }, false);
    const lost = await world.run('2026-12-03', { notes: [EMPTY, ...problems(DAY_3, [rowOf('Budget.xlsx')])] });
    const back = await world.run('2026-12-04', { notes: [BUDGET, ...problems('2026-12-04T08:00:05.000Z', [])] });

    expect([open.paths, lost.paths, back.paths]).toEqual([[BUDGET.path], [], [BUDGET.path]]);
  });

  it('names the last update that it knows, in the form of its folder', async () => {
    const world = await worldWith([rowOf('Budget.xlsx')]);

    expect(JSON.parse(world.files.written[LIST] ?? '{}').readTo).toBe('2026-12-01T08-00-05.000Z');
  });

  it('keeps a file that has no card yet', async () => {
    const world = await worldWith([rowOf('Plan.docx')]);
    await world.run('2026-12-02', { notes: problems(DAY_2, []) });

    expect(JSON.parse(world.files.written[LIST] ?? '{}').files).toEqual([{ folder: THREAD, item: 'Plan.docx', told: '' }]);
  });

  it('lets a file go when its thread is not in the copy', async () => {
    const world = await worldWith([rowOf('Budget.xlsx', { place: 'threads/2026-12/gone/gone.md' })]);

    expect(JSON.parse(world.files.written[LIST] ?? '{}').files).toEqual([]);
  });
});

describe('a file that another program holds', () => {
  const DAY_4 = '2026-12-04T08:00:05.000Z';
  const heldCard = `${STORE}/${BUDGET.path}`;
  const problemFile = (at: string): string => `${STORE}/_runs/${at.replaceAll(':', '-')}/problems.jsonl`;

  it('is a card with no file in it: it is no news, and the file is news when it comes', async () => {
    const world = await worldWith([rowOf('Budget.xlsx')]);
    world.hold([heldCard]);
    const held = await world.run('2026-12-02', { notes: [EMPTY, ...problems(DAY_2, [])] });
    world.hold([]);
    const empty = await world.run('2026-12-03', { notes: problems(DAY_3, []) });
    const came = await world.run('2026-12-04', { notes: [BUDGET, ...problems(DAY_4, [])] });

    expect([held.paths, empty.paths, came.paths]).toEqual([[], [], [BUDGET.path]]);
  });

  it('is a card with the file in it: it is news one time, when the card can be read, also after two days and an open run', async () => {
    const world = await worldWith([rowOf('Budget.xlsx')]);
    world.hold([heldCard]);
    const held = await world.run('2026-12-02', { notes: [BUDGET, ...problems(DAY_2, [])] });
    const longer = await world.run('2026-12-03', { notes: problems(DAY_3, []) });
    world.hold([]);
    const open = await world.run('2026-12-04', { notes: problems(DAY_4, []) }, false);
    const closed = await world.run('2026-12-05', { notes: problems('2026-12-05T08:00:05.000Z', []) });
    const after = await world.run('2026-12-06', { notes: problems('2026-12-06T08:00:05.000Z', []) });

    expect([held.paths, longer.paths, open.paths, closed.paths, after.paths]).toEqual([[], [], [BUDGET.path], [BUDGET.path], []]);
  });

  it('is an old card that no update wrote again: it is no news later', async () => {
    const world = await worldWith([]);
    await world.run('2026-12-02', { notes: [BUDGET, ...problems(DAY_2, [])] });
    world.hold([heldCard]);
    // The problem file of a day before comes back into the list, as at the first look of this version.
    await world.sync(DAY_1, { notes: problems(DAY_1, [rowOf('Budget.xlsx')]) });
    await world.files.writeText(LIST, '');
    const held = await world.run('2026-12-03', { notes: problems(DAY_3, []) });
    world.hold([]);
    const { paths } = await world.run('2026-12-04', { notes: problems(DAY_4, []) });

    expect([held.paths, paths]).toEqual([[], []]);
  });

  it('is the list: it stays as it is, and only the news of this run is lost', async () => {
    const world = await worldWith([rowOf('Plan.docx')]);
    const before = world.files.written[LIST];
    world.hold([LIST]);
    const held = await world.run('2026-12-02', { notes: problems(DAY_2, [rowOf('Budget.xlsx')]) });
    const kept = world.files.written[LIST];
    world.hold([]);
    const { paths } = await world.run('2026-12-03', { notes: [BUDGET, card('Plan.docx'), ...problems(DAY_3, [])] });

    expect([held.paths, kept]).toEqual([[], before]);
    expect(new Set(paths)).toEqual(new Set([BUDGET.path, card('Plan.docx').path]));
  });

  it('is a problem file: the next run reads it', async () => {
    const world = await worldWith([rowOf('Plan.docx')]);
    await world.sync('2026-12-01T18:00:00.000Z', { notes: problems('2026-12-01T18:00:00.000Z', [rowOf('Budget.xlsx')]) });
    world.hold([problemFile('2026-12-01T18:00:00.000Z')]);
    const held = await world.run('2026-12-02', { notes: problems(DAY_2, []) });
    world.hold([]);
    const { paths } = await world.run('2026-12-03', { notes: [BUDGET, ...problems(DAY_3, [])] });

    expect([held.paths, paths]).toEqual([[], [BUDGET.path]]);
  });

  it('is a problem file and a card: a problem file that is read again changes nothing on the list', async () => {
    const [first, second] = ['2026-12-01T18:00:00.000Z', '2026-12-01T19:00:00.000Z'];
    const world = await worldWith([]);
    await world.sync(first, { notes: problems(first, [rowOf('Budget.xlsx')]) });
    await world.sync(second, { notes: problems(second, [rowOf('Plan.docx')]) });
    world.hold([problemFile(second), heldCard]);
    const held = await world.run('2026-12-02', { notes: [BUDGET, ...problems(DAY_2, [])] });
    world.hold([problemFile(second)]);
    const { paths } = await world.run('2026-12-03', { notes: problems(DAY_3, []) });

    expect([held.paths, paths]).toEqual([[], [BUDGET.path]]);
  });
});

describe('the edges of the missed files', () => {
  it('looks for a file only in its own thread', async () => {
    const other = 'Mailbox/threads/2026-12/other';
    const failed = [rowOf('Budget.xlsx'), rowOf('Budget.xlsx', { place: 'threads/2026-12/other/other.md' })];
    const missing = { ...EMPTY, path: `${other}/_attachments/Budget.xlsx.md` };
    const world = await worldWith([]);
    await world.sync('2026-12-01T18:00:00.000Z', { notes: [EMPTY, missing, ...problems('2026-12-01T18:00:00.000Z', failed)] });
    const { paths } = await world.run('2026-12-02', { notes: [BUDGET, ...problems(DAY_2, [])] });

    expect(paths).toEqual([BUDGET.path]);
  });

  it('keeps the last update that it knows when the next one cannot be read', async () => {
    const world = await worldWith([rowOf('Budget.xlsx')]);
    await world.run('2026-12-02', { notes: [{ path: '.last-update.json', text: '{', row: null }] });

    expect(JSON.parse(world.files.written[LIST] ?? '{}').readTo).toBe('2026-12-01T08-00-05.000Z');
  });
});
