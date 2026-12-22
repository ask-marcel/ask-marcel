import { describe, expect, it } from 'bun:test';
import { bodyHash } from '../domain/reading-cut.ts';
import type { ReadingItem } from '../domain/reading-items.ts';
import { itemId } from '../domain/reading-items.ts';
import type { NewsRow } from '../domain/reading-sources.ts';
import { createFilesFake } from '../test-helpers/files-fake.ts';
import type { FilesFakeSeed } from '../test-helpers/files-fake.ts';
import { createStoreFake } from '../test-helpers/store-fake.ts';
import type { Context } from './reading-build.ts';
import { builtOf, textOr, withCarried } from './reading-build.ts';

const AT = '2026-12-18T06:00:00Z';
const NOTE = '---\ntitle: Weekly meeting\n---\n\nThe meeting is at ten.\n';

const CONTEXT: Context = { cursor: '2026-12-18T05:00:00Z', rules: [], mails: new Map(), listing: [], hashes: new Map(), outputs: [] };

const depsOf = (seed: FilesFakeSeed = {}): Parameters<typeof builtOf>[0] => ({ files: createFilesFake(seed), store: createStoreFake(), storeFolder: 'store' });

const plain = { text: '', attachments: [], marks: [], carried: null, runs: 0, state: 'to-read', rule: null } as const;

describe('the item of one news row', () => {
  it('gives a mail that the index does not know no source, and the mark that its text is missing', async () => {
    const row: NewsRow = { source: 'mail', key: '<a@x>', at: AT, from: 'a@example.com', subject: 'Offer', folder: 'Inbox' };

    expect(await builtOf(depsOf(), CONTEXT, row)).toStrictEqual({
      item: {
        ...plain,
        id: itemId('mail', '<a@x>'),
        kind: 'mail',
        source: '',
        title: 'Offer',
        at: AT,
        marks: ['The program did not find the text of this mail in its thread note.'],
      },
    });
  });

  it('keeps the hash of the body of a calendar event, a task and another note, with the whole note as text', async () => {
    const paths = ['Calendar/2026-12-18 Meeting.md', 'Planner/Plan/Meeting.md', 'Notes/Meeting.md'];
    const deps = depsOf({ texts: Object.fromEntries(paths.map((path) => [`store/${path}`, NOTE])) });
    const built = await Promise.all(paths.map(async (path) => builtOf(deps, CONTEXT, { source: 'file', path, at: AT })));

    expect(built[1]).toStrictEqual({
      item: { ...plain, id: itemId('task', `Planner/Plan/Meeting.md@${AT}`), kind: 'task', source: 'Planner/Plan/Meeting.md', title: 'Weekly meeting', at: AT, text: NOTE.trim() },
      hash: { path: 'Planner/Plan/Meeting.md', hash: bodyHash(NOTE) },
    });
    expect(built.map((one) => one?.hash?.path)).toEqual(paths);
  });

  it('keeps no hash of a chat note', async () => {
    const path = 'Chats/Team/2026-12-18.md';
    const note = '---\nsource: teams-chat\n---\n\n### 06:00 · Person\n\nmessage_id `m1`\n\nHello\n';
    const built = await builtOf(depsOf({ texts: { [`store/${path}`]: note } }), CONTEXT, { source: 'file', path, at: AT });

    expect(built === undefined ? [] : Object.keys(built)).toEqual(['item']);
  });

  it('gives a document that did not change after the cursor as a re-save', async () => {
    const path = 'OneDrive/Documents/Offer.md';
    const context = { ...CONTEXT, listing: [{ path, modifiedAt: '2026-12-18T04:00:00Z' }] };
    const built = await builtOf(depsOf({ texts: { [`store/${path}`]: NOTE } }), context, { source: 'file', path, at: AT });

    expect(built?.item.state).toBe('resave');
  });

  it('reads a plugin file from the output folder of its own plugin', async () => {
    const context = {
      ...CONTEXT,
      outputs: [
        { plugin: 'weather', folder: 'out/weather' },
        { plugin: 'tickets', folder: 'out/tickets' },
      ],
    };
    const deps = depsOf({ texts: { 'out/tickets/t1.md': ' Ticket 1 is open \n' } });

    expect(await builtOf(deps, context, { source: 'plugin', plugin: 'tickets', path: 't1.md', at: AT })).toStrictEqual({
      item: { ...plain, id: itemId('plugin', `out/tickets/t1.md@${AT}`), kind: 'plugin', source: 'out/tickets/t1.md', title: 'tickets: t1.md', at: AT, text: 'Ticket 1 is open' },
    });
  });
});

describe('the text of a file, or nothing', () => {
  it('is empty when the file cannot be read', async () => {
    const files = createFilesFake({ texts: { 'a.md': 'A' } });

    expect([await textOr(files, 'a.md'), await textOr(files, 'missing.md')]).toEqual(['A', '']);
  });
});

const carried = (kind: ReadingItem['kind'], source: string): ReadingItem => ({
  id: `${kind}-1`,
  kind,
  source,
  title: 'x',
  at: AT,
  text: '',
  attachments: [],
  marks: [],
  carried: '2026-12-17',
  runs: 1,
});

describe('the carried items', () => {
  it('look for a plugin file in its folder and for a note in the listing of the store', async () => {
    const items = await withCarried(depsOf({ missing: ['out/tickets/gone.md'] }), CONTEXT, [
      carried('plugin', 'out/tickets/t1.md'),
      carried('plugin', 'out/tickets/gone.md'),
      carried('document', 'OneDrive/gone.md'),
    ]);

    expect(items.map((item) => item.state)).toEqual(['to-read', 'lost-pruned', 'lost-pruned']);
  });
});
