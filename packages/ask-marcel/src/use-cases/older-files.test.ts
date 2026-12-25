import { describe, expect, it } from 'bun:test';
import type { LateWorld, Ran, Written } from '../test-helpers/late-world.ts';
import { chosenOf, createLateWorld } from '../test-helpers/late-world.ts';

// The first update of a new sync tool writes the notes of old files again, with no row in the change file. The run on 1 December
// is closed: its collect started at 08:00:01 and ended one minute later.
const [OLD, LAST, WHILE, NEW] = ['2026-10-01T09:00:00Z', '2026-11-20T09:00:00Z', '2026-12-01T08:00:30Z', '2026-12-01T20:00:00Z'];
const [LIBRARY, THREAD, MEETING] = ['SharePoint sites/Offers/Documents', 'Group inboxes/Garden/threads/seeds', 'Calendar/2026-12-09/Review'];

const note = (path: string, fields: Readonly<Record<string, string>>): Written => ({
  path,
  text: ['---', ...Object.entries(fields).map(([name, value]) => `${name}: "${value}"`), '---', '', 'The text.', ''].join('\n'),
  row: null,
});
const inLibrary = (name: string, at = OLD): Written => note(`${LIBRARY}/${name}.md`, { last_modified: at });
const onMail = (name: string, at = OLD): Written => note(`${THREAD}/_attachments/${name}.md`, { received: at });
const inMeeting = (name: string): Written => note(`${MEETING}.attachments/${name}.md`, { name });
const linked = (changedAt: string, linkedAt: string): Written => note('Chats/Sam/2026-11-20/_linked/Plan.docx.md', { in_message: linkedAt, last_modified: changedAt });
const meeting = (at = OLD): Written => note(`${MEETING}.md`, { last_modified: at });

const changeFile = (...lines: ReadonlyArray<string>): Written => ({
  path: '_runs/2026-12-02T07-00-00.000Z/changes.jsonl',
  text: lines.map((line) => `${line}\n`).join(''),
  row: null,
});
const rowOf = (path: string, kind = 'updated'): string => JSON.stringify({ run: '2026-12-02T07:00:00.000Z', path, kind, when: OLD });

const createCopy = async (): Promise<LateWorld> => {
  const world = createLateWorld();
  await world.sync('2026-12-01T07:00:00.000Z', { chosen: chosenOf([]), mails: [], notes: [{ path: 'Calendar/2026-12-01/a.md', row: {} }, meeting()] });
  await world.run('2026-12-01');
  return world;
};
const runWith = async (notes: ReadonlyArray<Written>): Promise<Ran> => {
  const world = await createCopy();
  return world.run('2026-12-02', { notes });
};
const lineOf = ({ digest }: Ran): string | undefined => digest.split('\n').find((line) => line.includes('in Microsoft 365 since the last plan'));
const MARK = '(older file, copied again or for the first time)';
const markedIn = ({ paths, digest }: Ran): ReadonlyArray<string> => paths.filter((path) => digest.includes(`changed file: ${path} ${MARK}`));

describe('old files that the update of the copy only read again', () => {
  it('stay in the list, after the other changes, with a mark and one sentence above them', async () => {
    const files = [inMeeting('Talk.msg'), inLibrary('Seats.csv', LAST), onMail('Offer.eml', '2026-11-25T09:00:00Z'), linked(OLD, '2026-11-24T09:00:00Z')];
    const [note, post] = [inLibrary('New.csv', NEW), 'Teams/Garden/General/2026-10-01/seeds.md'];
    const ran = await runWith([...files, note, { path: post, row: {} }]);

    const old = files.map(({ path }) => path);
    expect([ran.paths.slice(0, 2).toSorted((left, right) => left.localeCompare(right)), new Set(ran.paths.slice(2)), new Set(markedIn(ran))]).toEqual([
      [note.path, post],
      new Set(old),
      new Set(old),
    ]);
    expect([ran.summary.news, ran.summary.extensionBaseline, ran.digest.split(MARK).length - 1]).toEqual([6, 0, 4]);
    expect(lineOf(ran)).toBe(
      'Tell the owner: 4 files did not change in Microsoft 365 since the last plan. The update of the copy copied them again, or for the first time. Nothing is lost. The list marks them: read the other changes first, then these, because the text of some can be new.'
    );
    expect(ran.digest.indexOf(post)).toBeLessThan(ran.digest.indexOf(MARK));
    expect(ran.digest.indexOf('Tell the owner: 4 files')).toBeLessThan(ran.digest.indexOf('## News'));
  });

  it('are also the ones inside a saved mail, which give only the time of their change', async () => {
    const inner = `${THREAD}/_attachments/Carrier/Seats.csv.md`;
    const [old, changed] = [note(inner, { last_modified: OLD }), note(inner, { last_modified: NEW })];
    const [first, second] = [await runWith([old]), await runWith([changed])];

    expect([markedIn(first), markedIn(second)]).toEqual([[inner], []]);
  });

  it('are told one time, also when it is one file with nothing else', async () => {
    const world = await createCopy();
    const ran = await world.run('2026-12-02', { notes: [note('Teams/Garden/General/2026-10-01/seeds/_attachments/Seeds.csv.md', { received: OLD })] });
    const next = await world.run('2026-12-03');

    expect([ran.summary.nothingNew, markedIn(ran).length, lineOf(ran)]).toEqual([
      false,
      1,
      'Tell the owner: 1 file did not change in Microsoft 365 since the last plan. The update of the copy copied it again, or for the first time. Nothing is lost. The list marks it: read the other changes first, then this one, because its text can be new.',
    ]);
    expect([next.summary.nothingNew, lineOf(next)]).toEqual([true, undefined]);
  });
});

describe('a file note with no sign that it is old', () => {
  const SEATS = inLibrary('Seats.csv');

  it.each<[string, Written, ReadonlyArray<Written>]>([
    ['its row says that it changed', SEATS, [changeFile(rowOf(SEATS.path))]],
    ['it has a row as a new one', SEATS, [changeFile(rowOf(SEATS.path, 'added'))]],
    ['the thread that carried it has a row', onMail('Seats.csv'), [changeFile(rowOf(`${THREAD}/seeds.md`))]],
    ['the meeting that carried it has a row', inMeeting('Seats.csv'), [changeFile(rowOf(`${MEETING}.md`))]],
    ['a line of a change file is damaged', SEATS, [changeFile('{"cut')]],
    ['the end of a change file is cut', SEATS, [{ ...changeFile(), text: `${rowOf('Teams/x.md')}\n{"run":` }]],
    ['it changed while the last collect ran', inLibrary('Seats.csv', WHILE), []],
    ['its mail came after the last plan', onMail('Seats.csv', NEW), []],
    ['its meeting changed after the last plan', inMeeting('Seats.csv'), [meeting(NEW)]],
    ['its meeting is not there', note('Calendar/2026-12-09/Gone.attachments/Seats.csv.md', { name: 'x' }), []],
    ['its note gives no time', note(`${LIBRARY}/Seats.csv.md`, {}), []],
    ['a linked file is newer than the message with the link', linked(LAST, OLD), []],
    ['the message with the link came after the last plan', linked(OLD, NEW), []],
    ['a linked file does not say when it changed', note('Chats/Sam/2026-11-20/_linked/Plan.docx.md', { in_message: OLD }), []],
    ['it is an old file on a new mail', note(`${THREAD}/_attachments/Seats.csv.md`, { received: NEW, last_modified: OLD }), []],
  ])('has no mark when %s', async (_, file, more) => {
    const ran = await runWith([file, ...more]);

    expect(ran.paths).toContain(file.path);
    expect([markedIn(ran), lineOf(ran)]).toEqual([[], undefined]);
  });

  it('keeps its mark when it came with a source that is late in the first copy', async () => {
    const missing = { kind: 'site', name: 'Offers', since: '2026-12-01', reason: 'failed at list: HTTP 429' };
    const world = createLateWorld();
    await world.sync('2026-12-01T07:00:00.000Z', { chosen: chosenOf([missing]), mails: [], notes: [meeting()] });
    await world.run('2026-12-01');
    const ran = await world.run('2026-12-02', { chosen: chosenOf([]), notes: [SEATS] });

    expect([ran.changes.map(({ path, maybeOlder }) => [path, maybeOlder]), lineOf(ran)]).toEqual([[[SEATS.path, true]], undefined]);
  });

  it('leaves the note of a meeting, a post and a chat day as it was', async () => {
    const paths = [`${MEETING}.md`, 'Teams/Garden/General/2026-10-01/seeds.md', 'Chats/Sam/2026-11-20.md'];
    const ran = await runWith(paths.map((path) => note(path, { last_modified: OLD })));

    expect([ran.paths.toSorted((left, right) => left.localeCompare(right)), lineOf(ran)]).toEqual([
      ['Calendar/2026-12-09/Review.md', 'Chats/Sam/2026-11-20.md', 'Teams/Garden/General/2026-10-01/seeds.md'],
      undefined,
    ]);
  });

  it('has no mark when a run folder of the sync tool can be gone', async () => {
    const world = await createCopy();
    const ran = await world.run('2027-03-01', { notes: [SEATS] });

    expect([ran.paths, markedIn(ran)]).toEqual([[SEATS.path], []]);
  });
});
