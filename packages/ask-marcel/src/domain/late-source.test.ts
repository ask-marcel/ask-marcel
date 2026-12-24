import { describe, expect, it } from 'bun:test';
import type { LateFolder, LatePlace, NoteRow } from './late-source.ts';
import { DEPTHS, judgeMail, judgeNote, lateFolders, noteRowsIn, parseLatePlaces, placesAfter, rowsOfNote } from './late-source.ts';

const AT = '2026-12-04T08:00:00.000Z';
const awaited = (kind: string, since?: string): { kind: string; name: string; reason: string; source: string; since?: string } => ({
  kind,
  name: kind,
  reason: '',
  source: kind,
  ...(since !== undefined && { since }),
});

describe('the folders that a missing source can come into', () => {
  it.each([
    ['mailbox', ['Mailbox'], 0],
    ['calendar', ['Calendar'], 0],
    ['chats', ['Chats'], 1],
    ['todo', ['To Do'], 1],
    ['group', ['Group inboxes'], 1],
    ['notebook', ['OneNote'], 1],
    ['lists', ['SharePoint lists'], 1],
    ['plan', ['Planner'], 1],
    ['team', ['Teams'], 2],
    ['site', ['SharePoint sites', 'OneDrive', 'Loop workspaces'], 2],
  ] as const)('%s', (kind, folders, depth) => {
    const present = new Map(folders.map((folder) => [folder, []]));

    const places = placesAfter([], { missing: [awaited(kind, '2026-12-01')], refused: [] }, { at: AT, cursor: undefined, present });

    expect(places).toEqual(folders.map((folder) => ({ folder, since: '2026-12-01', folders: {} })));
    expect(DEPTHS.get(folders[0])).toBe(depth);
  });

  it('a folder that is late is one that came after the last closed run', () => {
    const place: LatePlace = { folder: 'Planner', since: '2026-12-01', folders: { 'Planner/A': null, 'Planner/B': '2026-12-03T08:00:00.000Z', 'Planner/C': AT } };

    expect(lateFolders([place], '2026-12-03T08:00:00.000Z')).toEqual([{ folder: 'Planner/C', since: '2026-12-01', arrivedAt: AT }]);
  });

  it('the record keeps only what has the form of it', () => {
    const good = { folder: 'Planner', since: null, folders: { 'Planner/A': null, 'Planner/B': AT } };
    const text = JSON.stringify({ places: [{ ...good, folders: { ...good.folders, 'Planner/C': 'x', 'Planner/D': 7 } }, { ...good, since: 7 }, { ...good, folder: 7 }, 'x'] });

    expect(parseLatePlaces(text)).toEqual([good]);
    expect([parseLatePlaces('{"places":{}}'), parseLatePlaces('x')]).toEqual([[], []]);
  });
});

const row = (when: string | null, more: Partial<NoteRow> = {}): NoteRow => ({ run: '2026-12-04T07:59:00.000Z', kind: 'added', when, ...more });
const noteOf = (line: string): string => `---\n${line}\n---\nlast_modified: 2026-12-03\n`;

describe('if an item of a late source is news', () => {
  const late: LateFolder = { folder: 'Planner/A', since: '2026-12-01', arrivedAt: AT };
  const unknown = { ...late, since: null };

  it('a mail: from two days before the question on, or with no day of it, before the arrival', () => {
    const times = ['2026-11-28T23:59:59Z', '2026-11-29T00:00:00Z', '2026-12-01T23:59:59Z', '2026-12-02T00:00:00Z'];

    expect(times.map((at) => judgeMail(late, at))).toEqual(['older', 'news', 'news', 'news']);
    expect(times.map((at) => judgeMail(unknown, at))).toEqual(['unsure', 'unsure', 'unsure', 'news']);
  });

  it.each(['last_modified', 'last_message', 'created', 'completed'])('the %s of a note counts, with quotes and without', (field) => {
    const old = [row('2026-10-01T00:00:00Z')];
    const judged = [`${field}: 2026-12-02`, `${field}: "2026-12-02T10:00:00Z"`, `${field}: 2026-10-02`, `x_${field}: 2026-12-02`, `${field}: soon`].map((line) =>
      judgeNote(late, old, noteOf(line))
    );

    expect(judged).toEqual(['news', 'news', 'older', 'older', 'older']);
  });

  it('only a row that came with the folder and has a time proves that a note is older', () => {
    const old = '2026-10-01T00:00:00Z';
    const cases = [
      [row(old)],
      [],
      [row(null)],
      [row(old), row(null)],
      [row(old, { run: '2026-12-04T09:00:00.000Z' })],
      [row(old, { kind: 'updated' })],
      [row('2026-11-29T00:00:00Z')],
    ];

    expect(cases.map((rows) => judgeNote(late, rows, ''))).toEqual(['older', 'unsure', 'unsure', 'unsure', 'unsure', 'news', 'news']);
    expect(judgeNote(unknown, [row(old)], '')).toBe('unsure');
  });

  it('a line of a change file counts only when it is whole', () => {
    const whole = { run: AT, path: 'Planner/A/one.md', kind: 'added', when: '2026-12-01T00:00:00Z' };
    const lines = [whole, { ...whole, path: 7 }, { ...whole, kind: 7 }, { ...whole, run: 'x' }, { ...whole, when: 'x' }].map((line) => JSON.stringify(line));

    const { run, kind, when } = whole;
    expect(noteRowsIn([...lines, '', '{"run":'].join('\n'))).toEqual([
      [whole.path, { run, kind, when }],
      [whole.path, { run, kind, when: null }],
    ]);
  });

  it('a file that came with an item has the rows of that item, or of the notes in the same folder', () => {
    const [day, event, other] = ['1', '2', '3'].map((run) => [row(null, { run })]) as [NoteRow[], NoteRow[], NoteRow[]];
    const rows = new Map([
      ['Chats/Sam/2026-12-01.md', day],
      ['Calendar/2026-12-09/Review.md', event],
      ['Calendar/2026-12-09/Weekly.md', other],
      ['Top.md', other],
    ]);

    expect(rowsOfNote(rows, 'Chats/Sam/2026-12-01.md')).toEqual(day);
    expect(rowsOfNote(rows, 'Chats/Sam/2026-12-01/_linked/Plan.docx.md')).toEqual(day);
    expect(rowsOfNote(rows, 'Calendar/2026-12-09/Review.attachments/Plan.docx.md')).toEqual(event);
    expect(rowsOfNote(rows, 'Calendar/2026-12-09/_attachments/Plan.docx.md')).toEqual([...event, ...other]);
    expect(rowsOfNote(rows, 'Calendar/2026-12-09/Plan.md')).toStrictEqual([]);
  });
});
