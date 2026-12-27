import { describe, expect, it } from 'bun:test';
import { failedLines, isPlanBehind, withFailedSources } from '../domain/failed-source.ts';
import { createClockFake } from '../test-helpers/clock-fake.ts';
import { createFilesFake } from '../test-helpers/files-fake.ts';
import type { FilesFake } from '../test-helpers/files-fake.ts';
import { createLoggerFake } from '../test-helpers/logger-fake.ts';
import { createStoreFake } from '../test-helpers/store-fake.ts';
import { createChanges } from './changes.ts';
import { failedSources, failedStateAt, keepTold } from './failed-sources.ts';
import type { FolderEntry } from './ports/files.ts';

// A library, a channel or a chat that fails has a row of its own, and no `failed at` row for its source. The rows and the
// state files have the form of ask-marcel-office-sync 0.3.0 (`sync-site.ts`, `sync-team.ts`, `sync-chats.ts`).
const [HOME, STORE] = ['work/.marcel', 'work/.marcel/store'];
const TIMES = ['2026-12-01T07:00:00.000Z', '2026-12-01T08:00:00.000Z', '2026-12-01T09:00:00.000Z'] as const;
const BUSY = 'TooManyRequests: over the limit at /sites/a1b2';

type Kind = 'site' | 'team' | 'chats';
const START: Readonly<Record<Kind, string>> = { site: 'its documents could not be listed', team: 'its posts could not be listed', chats: 'its messages could not be read' };
const partOf = (kind: Kind, source: string, item: string, reason = BUSY): string =>
  JSON.stringify({ version: 1, source_kind: kind, source, list: 'failed', place: null, day: null, item, kind: 'unknown', message: `${START[kind]}: ${reason}` });
const wholeOf = (kind: string, source: string, reason = BUSY): string =>
  JSON.stringify({ version: 1, source_kind: kind, source, list: 'failed', place: null, day: null, item: source, kind: 'unknown', message: `failed at sync: ${reason}` });

const PARTS: Readonly<Partial<Record<string, string>>> = { site: 'drives', team: 'channels', chats: 'chats' };
type Kept = { readonly folder: string; readonly kind: string; readonly name: string; readonly parts?: ReadonlyArray<string> };
const [CHATS, TEAM, SITE]: readonly [Kept, Kept, Kept] = [
  { folder: 'Chats', kind: 'chats', name: 'Chats', parts: ['Budget', 'Lunch'] },
  { folder: 'Teams/Garden', kind: 'team', name: 'Garden', parts: ['General', 'Tools'] },
  { folder: 'SharePoint sites/Garden', kind: 'site', name: 'Garden', parts: ['Documents', 'Pictures'] },
];

const folderEntry = (name: string): FolderEntry => ({ name, isFolder: true, modifiedAt: TIMES[0] });

// The store has these sources, and no other one.
const keep = async (files: FilesFake, folders: Record<string, ReadonlyArray<FolderEntry>>, sources: ReadonlyArray<Kept>): Promise<void> => {
  for (const key of Object.keys(folders)) Reflect.deleteProperty(folders, key);
  folders[STORE] = ['_runs', ...new Set(sources.map(({ folder }) => folder.split('/', 1)[0] ?? ''))].map((name) => folderEntry(name));
  for (const { folder, kind, name, parts = [] } of sources) {
    const [top = '', inside = ''] = folder.split('/', 2);
    if (inside !== '') folders[`${STORE}/${top}`] = [...(folders[`${STORE}/${top}`] ?? []), folderEntry(inside)];
    const held = Object.fromEntries(parts.map((part, index) => [`id${index}`, { name: part }]));
    await files.writeText(`${STORE}/${folder}/.sync-state.json`, JSON.stringify({ version: 1, source: { kind, id: 'x', name }, [PARTS[kind] ?? 'items']: held }));
  }
};

type Update = { readonly at: string; readonly rows: ReadonlyArray<string>; readonly sources?: ReadonlyArray<Kept> };
type Told = { readonly lines: ReadonlyArray<string>; readonly digest: string; readonly isPlanDue: boolean };

const newStore = (): ((update: Update) => Promise<Told>) => {
  const folders: Record<string, ReadonlyArray<FolderEntry>> = {};
  const files = createFilesFake({ entries: folders });
  // One update, the change gate, and the plan when it is due.
  return async ({ at, rows, sources = [CHATS, TEAM, SITE] }) => {
    await keep(files, folders, sources);
    await files.writeText(`${STORE}/.last-update.json`, JSON.stringify({ at }));
    if (rows.length > 0) await files.writeText(`${STORE}/_runs/${at.replaceAll(':', '-')}/problems.jsonl`, rows.join('\n'));
    const state = await failedSources(files, HOME, STORE, { startedAt: at, cursor: TIMES[0] });
    if (state === undefined) throw new Error('no state');
    const isPlanDue = isPlanBehind(state, new Date(at));
    if (isPlanDue) await keepTold(files, HOME, state, new Date(at));
    // The plan reads the state from the disk.
    const kept = await failedStateAt(files, HOME);
    return { lines: failedLines(kept ?? { sources: [] }, 'UTC'), digest: withFailedSources('# T\n\nend', state, new Date(at), false), isPlanDue };
  };
};

// The lines after a good update and one with these rows.
const linesOf = async (rows: ReadonlyArray<string>, sources?: ReadonlyArray<Kept>): Promise<ReadonlyArray<string>> => {
  const run = newStore();
  await run({ at: TIMES[0], rows: [], sources });
  const { lines } = await run({ at: TIMES[1], rows, sources });
  return lines;
};

const SINCE = 'since 2026-12-01 08:00. Reason: Microsoft is busy. Ask Marcel tries again by itself.';

describe('a part of a source that fails', () => {
  it.each([
    ['library', partOf('site', 'Garden', 'Documents'), 'Garden, library Documents'],
    ['channel', partOf('team', 'Garden', 'General'), 'Garden, channel General'],
    ['chat', partOf('chats', 'Chats', 'Budget'), 'Chats, chat Budget'],
  ])('is named in the plan: a %s', async (_, row, name) => {
    expect(await linesOf([row])).toEqual([`- **Not updated: ${name}**, ${SINCE}`]);
  });

  it('makes the plan one time, and only the digest has the raw reason', async () => {
    const run = newStore();
    const row = partOf('site', 'Garden', 'Documents');
    await run({ at: TIMES[0], rows: [] });

    const [first, second] = [await run({ at: TIMES[1], rows: [row] }), await run({ at: TIMES[2], rows: [row] })];

    expect([first.isPlanDue, second.isPlanDue]).toEqual([true, false]);
    expect(first.digest).toContain(`- Garden, library Documents is not updated, since ${TIMES[1]}. Reason: ${BUSY}`);
    expect(second.lines).toEqual(first.lines);
  });

  it.each([
    ['a single file', JSON.stringify({ version: 1, source_kind: 'site', source: 'Garden', list: 'failed', item: 'Budget.xlsx', message: 'transient: timeout' })],
    ['a cause of another kind of source', partOf('site', 'Garden', 'Documents').replace('"site"', '"team"')],
    ['an item of a source with no parts', partOf('site', 'Garden', 'Documents').replace('"site"', '"mailbox"')],
    ['a part with no name', partOf('site', 'Garden', 'Documents').replace('"Documents"', 'null')],
  ])('is not %s', async (_, row) => {
    expect(await linesOf([row])).toEqual([]);
  });

  it('is told as its source when each part that the store has fails', async () => {
    const rows = [partOf('team', 'Garden', 'General'), partOf('team', 'Garden', 'Tools'), partOf('site', 'Garden', 'Documents')];

    expect(await linesOf(rows)).toEqual([`- **Not updated: Garden**, ${SINCE}`, `- **Not updated: Garden, library Documents**, ${SINCE}`]);
  });

  it('is told by its own name when another source with the same name still has a part that works', async () => {
    const twin: Kept = { ...TEAM, folder: 'Teams/Garden 2', parts: ['News'] };
    const rows = [partOf('team', 'Garden', 'General'), partOf('team', 'Garden', 'Tools')];

    expect(await linesOf(rows, [TEAM, twin])).toHaveLength(2);
    expect(await linesOf([partOf('team', 'Garden', 'General')], [TEAM, { ...twin, name: 'Roof', parts: ['General'] }])).toEqual([
      `- **Not updated: Garden, channel General**, ${SINCE}`,
    ]);
  });

  it.each([
    ['a library of a site with the same name', partOf('site', 'Garden', 'Documents', 'accessDenied: no')],
    ['a channel of another team', partOf('team', 'Roof', 'News', 'accessDenied: no')],
  ])('is told as its source also when another reason stops %s', async (_, other) => {
    const lines = await linesOf([partOf('team', 'Garden', 'General'), partOf('team', 'Garden', 'Tools'), other]);

    expect(lines).toHaveLength(2);
    expect(lines[0]).toBe(`- **Not updated: Garden**, ${SINCE}`);
  });

  it('is told by its own name when the parts fail for different reasons', async () => {
    const rows = [partOf('team', 'Garden', 'General', 'itemNotFound: gone'), partOf('team', 'Garden', 'Tools')];

    expect(await linesOf(rows)).toEqual([
      '- **Not updated: Garden, channel General**, since 2026-12-01 08:00. Reason: Microsoft does not find it any more. It was perhaps moved or deleted.',
      `- **Not updated: Garden, channel Tools**, ${SINCE}`,
    ]);
  });

  it('has its name in one line, with no markdown, and cut when it is long', async () => {
    expect(await linesOf([partOf('team', 'Gar\nden', 'A\n- [ ] **Pay** now')])).toEqual([String.raw`- **Not updated: Gar den, channel A - \[ \] \*\*Pay\*\* now**, ${SINCE}`]);
    expect(await linesOf([wholeOf('site', 'Gar\n# den')])).toEqual([`- **Not updated: Gar # den**, ${SINCE}`]);
    const [fits, long] = ['x'.repeat(60), 'y'.repeat(61)];
    expect(await linesOf([wholeOf('site', fits), wholeOf('site', long)])).toEqual([
      `- **Not updated: ${'x'.repeat(60)}**, ${SINCE}`,
      `- **Not updated: ${'y'.repeat(60)}...**, ${SINCE}`,
    ]);
  });

  it('is known in the store by the same name when the name has a line break', async () => {
    const team: Kept = { ...TEAM, name: 'Gar\nden', parts: ['A\nB'] };

    expect(await linesOf([partOf('team', 'Gar\nden', 'A\nB')], [CHATS, team])).toEqual([`- **Not updated: Gar den**, ${SINCE}`]);
  });

  it('has its raw reason in one line', async () => {
    const run = newStore();
    const { digest } = await run({ at: TIMES[1], rows: [partOf('site', 'Garden', 'Documents', 'throttled:\n too  many ')] });

    expect(digest).toContain('Reason: throttled: too many\n');
  });

  it('is told by its own name when the store cannot say which parts it has', async () => {
    expect(await linesOf([partOf('team', 'Garden', 'General')], [])).toEqual([`- **Not updated: Garden, channel General**, ${SINCE}`]);
  });

  it('comes after the whole sources, one time each, and after five lines there is only a count', async () => {
    const many = Array.from({ length: 16 }, (_, index) => partOf('chats', 'Chats', `Chat ${index}`));

    const lines = await linesOf([partOf('chats', 'Chats', 'Chat 0', 'accessDenied: no'), ...many, wholeOf('calendar', 'Calendar')]);

    expect(lines).toHaveLength(6);
    expect(lines[0]).toStartWith('- **Not updated: Calendar**');
    expect(lines[1]).toBe(`- **Not updated: Chats, chat Chat 0**, ${SINCE}`);
    expect(lines[5]).toBe('- **Not updated:** and 12 more.');
  });

  it('has its line up to five of them', async () => {
    const lines = await linesOf(['A', 'B', 'C', 'D', 'E'].map((name) => partOf('chats', 'Chats', name)));

    expect(lines).toHaveLength(5);
    expect(lines[4]).toStartWith('- **Not updated: Chats, chat E**');
  });

  it('makes the change gate ask for a plan, with nothing new', async () => {
    const [index, collect, snapshot] = [`${STORE}/Mailbox/_meta/messages.jsonl`, `${HOME}/collect.json`, 'state/messages-2026-12-01T06-50-00Z.jsonl'];
    const texts = {
      [index]: '',
      [collect]: JSON.stringify({ ok: true, startedAt: TIMES[1], endedAt: TIMES[1], sources: [], agentPlugins: [] }),
      [`${HOME}/state.json`]: JSON.stringify({ cursor: TIMES[0], snapshot }),
      [`${STORE}/.last-update.json`]: JSON.stringify({ at: TIMES[1] }),
      [`${STORE}/_runs/${TIMES[1].replaceAll(':', '-')}/problems.jsonl`]: partOf('site', 'Garden', 'Documents'),
    };
    const files = createFilesFake({ texts });
    const store = createStoreFake({ indexes: { [index]: [], [`${HOME}/${snapshot}`]: [] } });
    const places = { files, store, home: HOME, workspace: 'work', storeFolder: STORE, marker: `${HOME}/store-sync.json` };
    const changes = createChanges({ ...places, logger: createLoggerFake(), clock: createClockFake(TIMES[1], 0), plugins: [], accounted: [] });

    expect(await changes(collect)).toMatchObject({ ok: true, value: { news: 0, owner: 0, nothingNew: false, failedSources: ['Garden, library Documents'] } });
  });

  it('has thirty lines in the digest, then a count', async () => {
    const run = newStore();
    const { digest } = await run({ at: TIMES[1], rows: Array.from({ length: 31 }, (_, index) => partOf('chats', 'Chats', `Chat ${index}`)) });

    expect(digest.split('\n').filter((line) => line.includes(' is not updated, '))).toHaveLength(30);
    expect(digest).toContain('- And 1 more are not updated.');
  });

  it('has its long name cut in the digest, and thirty lines at most for what works again', async () => {
    const run = newStore();
    const names = Array.from({ length: 31 }, (_, index) => `Chat ${index}`);
    const first = await run({ at: TIMES[1], rows: [...names.map((name) => wholeOf('site', name)), wholeOf('site', 'y'.repeat(121))] });
    const { digest } = await run({ at: TIMES[2], rows: [wholeOf('site', 'x'.repeat(120)), wholeOf('site', 'z'.repeat(121))] });
    const { digest: last } = await run({ at: '2026-12-01T10:00:00.000Z', rows: [] });

    expect(first.isPlanDue).toBe(true);
    expect(digest).toContain(`- ${'x'.repeat(120)} is not updated, `);
    expect(digest).toContain(`- ${'z'.repeat(120)}... is not updated, `);
    expect(digest.split('\n').filter((line) => line.includes('any more.'))).toHaveLength(30);
    expect(digest).toContain('- And 2 more do not fail now.');
    expect(last).toContain(`- ${'z'.repeat(120)}... does not fail any more.`);
    expect(last).not.toContain(' more do not fail now.');
  });

  it('does not make a gap of all chats', async () => {
    const run = newStore();
    await run({ at: TIMES[1], rows: [partOf('chats', 'Chats', 'Budget')] });

    const { digest } = await run({ at: TIMES[2], rows: [] });

    expect(digest).toContain('- Chats, chat Budget does not fail any more.');
    expect(digest).not.toContain('The chats work again');
  });
});

// The lines on sources that work again, after a run with the rows `first`.
const againAfter = async (
  first: ReadonlyArray<string>,
  { first: kept, ...next }: Omit<Update, 'at'> & { readonly first?: ReadonlyArray<Kept> }
): Promise<ReadonlyArray<string>> => {
  const run = newStore();
  await run({ at: TIMES[1], rows: first, sources: kept });
  const { digest } = await run({ at: TIMES[2], ...next });
  return digest.split('\n').filter((line) => line.includes('any more') || line.includes('work again'));
};

describe('the line that a source works again', () => {
  const PART = partOf('team', 'Garden', 'General');

  it('does not come while a part of it still fails, or while its whole source fails', async () => {
    expect(await againAfter([wholeOf('team', 'Garden')], { rows: [PART] })).toEqual([]);
    expect(await againAfter([PART], { rows: [wholeOf('team', 'Garden')] })).toEqual([]);
  });

  it('comes while a part of another source fails', async () => {
    expect(await againAfter([wholeOf('calendar', 'Calendar')], { rows: [PART] })).toEqual(['- Calendar does not fail any more.']);
    expect(await againAfter([wholeOf('team', 'Gard')], { rows: [PART] })).toEqual(['- Gard does not fail any more.']);
  });

  it('does not come for a chat that the update gave up, in that update and in the next ones', async () => {
    const [budget, lunch] = [partOf('chats', 'Chats', 'Budget'), partOf('chats', 'Chats', 'Lunch')];
    const givenUp = budget.replace('"failed"', '"given-up"');

    expect(await againAfter([budget], { rows: [givenUp] })).toEqual([]);
    expect(await againAfter([budget, lunch], { rows: [givenUp] })).not.toContain('- Chats does not fail any more.');
    expect(await againAfter([budget, wholeOf('calendar', 'Calendar')], { rows: [givenUp] })).toEqual(['- Calendar does not fail any more.']);

    const run = newStore();
    await run({ at: TIMES[0], rows: [budget] });
    await run({ at: TIMES[1], rows: [givenUp] });
    const later = await run({ at: TIMES[2], rows: [] });
    expect(later).toMatchObject({ lines: [], isPlanDue: false });
    expect(later.digest).not.toContain('any more');
  });

  it('does not come for a source or a channel that the owner stopped', async () => {
    expect(await againAfter([wholeOf('team', 'Garden')], { rows: [], sources: [CHATS, SITE] })).toEqual([]);
    expect(await againAfter([wholeOf('team', 'Garden')], { rows: [], sources: [{ ...TEAM, folder: 'Teams/Roof', name: 'Roof' }] })).toEqual([]);
    expect(await againAfter([wholeOf('chats', 'Chats')], { rows: [], sources: [TEAM] })).toEqual([]);
    expect(await againAfter([PART], { rows: [], sources: [CHATS, { ...TEAM, parts: ['Tools'] }] })).toEqual([]);
  });

  it('comes for a source that the store keeps, and when the store does not tell', async () => {
    expect(await againAfter([wholeOf('team', 'Garden')], { rows: [] })).toEqual(['- Garden does not fail any more.']);
    expect(await againAfter([wholeOf('team', 'Garden')], { rows: [], sources: [] })).toEqual(['- Garden does not fail any more.']);
  });

  it('comes for a source that the store did not keep when it failed', async () => {
    expect(await againAfter([wholeOf('team', 'Garden')], { rows: [], first: [CHATS], sources: [CHATS] })).toEqual(['- Garden does not fail any more.']);
  });

  it('does not take the archive of the store for a source', async () => {
    const archived: Kept = { ...TEAM, folder: '_archive/Garden' };

    expect(await againAfter([wholeOf('team', 'Garden')], { rows: [], sources: [CHATS, archived] })).toEqual([]);
  });

  it('does not lose the first time of a source that still fails when its state file cannot be read', async () => {
    const run = newStore();
    await run({ at: TIMES[0], rows: [] });
    const first = await run({ at: TIMES[1], rows: [wholeOf('team', 'Garden')] });

    const { lines } = await run({ at: TIMES[2], rows: [wholeOf('team', 'Garden')], sources: [CHATS] });

    expect(lines).toEqual(first.lines);
  });
});

const rowsOf = (last = BUSY): ReadonlyArray<string> => [wholeOf('chats', 'Chats'), wholeOf('group', 'Garden (group inbox)'), wholeOf('lists', 'Garden (lists)', last)];

describe('an update in which each source fails', () => {
  const GROUP: Kept = { folder: 'Group inboxes/Garden', kind: 'group', name: 'Garden' };
  const LISTS: Kept = { folder: 'SharePoint lists/Garden', kind: 'lists', name: 'Garden' };

  it('gives one line, with the time from which all of them fail', async () => {
    const run = newStore();
    const sources = [CHATS, GROUP, LISTS];
    await run({ at: TIMES[0], rows: rowsOf().slice(0, 1), sources });

    const { lines } = await run({ at: TIMES[1], rows: rowsOf(), sources });

    expect(lines).toEqual([`- **Nothing was updated**, ${SINCE}`]);
  });

  it('gives one line also with the people directory in the copy: no update asks for it, so it cannot fail', async () => {
    const PEOPLE: Kept = { folder: 'People', kind: 'people', name: 'People' };
    const EACH = [CHATS, GROUP, LISTS, PEOPLE];

    expect(await linesOf(rowsOf(), EACH)).toEqual([`- **Nothing was updated**, ${SINCE}`]);
    expect(await linesOf(rowsOf().slice(1), EACH)).toHaveLength(2);
    expect(await linesOf([], [PEOPLE])).toEqual([]);
  });

  it('gives a line for each one when the store cannot be listed: nobody knows then if each one failed', async () => {
    expect(await linesOf(rowsOf(), [])).toHaveLength(3);
  });

  it('gives a line for each one when the reasons differ, one works, or there is only one', async () => {
    expect(await linesOf(rowsOf('accessDenied: no'), [CHATS, GROUP, LISTS])).toHaveLength(3);
    expect(await linesOf(rowsOf(), [CHATS, GROUP, LISTS, TEAM])).toHaveLength(3);
    expect(await linesOf([wholeOf('chats', 'Chats')], [CHATS])).toEqual([`- **Not updated: Chats**, ${SINCE}`]);
  });
});

// The names in the lines of the plan, each with its time.
const sinceOf = ({ lines }: Told): ReadonlyArray<string> => lines.map((line) => line.replace(/^- \*\*Not updated: (.*)\*\*, since (.*)\. Reason.*$/, '$1 $2'));

describe('the time since when a source fails', () => {
  const [GENERAL, TOOLS] = [partOf('team', 'Garden', 'General'), partOf('team', 'Garden', 'Tools')];
  const REFUSED = partOf('team', 'Garden', 'Tools', 'accessDenied: no');
  const LAST = '2026-12-01T10:00:00.000Z';

  it('stays the earliest one when its parts become one line, and when they get their own lines again', async () => {
    const run = newStore();
    await run({ at: TIMES[0], rows: [] });
    await run({ at: TIMES[1], rows: [TOOLS] });

    expect(sinceOf(await run({ at: TIMES[2], rows: [GENERAL, TOOLS] }))).toEqual(['Garden 2026-12-01 08:00']);
    expect(sinceOf(await run({ at: LAST, rows: [GENERAL, REFUSED] }))).toEqual(['Garden, channel General 2026-12-01 08:00', 'Garden, channel Tools 2026-12-01 08:00']);
  });

  it('is the one of the part that failed first, also when it was open', async () => {
    const run = newStore();
    await run({ at: TIMES[0], rows: [REFUSED] });
    await run({ at: TIMES[1], rows: [GENERAL, REFUSED] });

    expect(sinceOf(await run({ at: TIMES[2], rows: [GENERAL, TOOLS] }))).toEqual(['Garden 2026-12-01 07:00 or earlier']);
  });

  it('is its own when the whole source fails after one part of it, or a part of another source failed', async () => {
    const run = newStore();
    await run({ at: TIMES[0], rows: [] });
    await run({ at: TIMES[1], rows: [TOOLS] });

    const rows = [wholeOf('team', 'Garden'), partOf('site', 'Garden', 'Documents')];
    expect(sinceOf(await run({ at: TIMES[2], rows }))).toEqual(['Garden 2026-12-01 09:00', 'Garden, library Documents 2026-12-01 09:00']);
  });
});
