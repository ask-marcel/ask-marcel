import { describe, expect, it } from 'bun:test';
import { NOT_KEPT, bodyHash } from '../domain/reading-cut.ts';
import { itemId } from '../domain/reading-items.ts';
import { jsonLines } from '../domain/reading-sources.ts';
import { NOTES_HASH } from './reading.ts';
import { HOME, STORE, COLLECT, RUN, READING, CURSOR, mailRow, fileRow, indexLine, setUp, carried, chatNote, docNote } from '../test-helpers/reading-setup.ts';

describe('reading: runs of different types (4.4)', () => {
  it('4.4.1 the first run makes no packs, and keeps the hash of each document, event, task and other note for the first done', async () => {
    const DOC = 'OneDrive/Documents/Offer.docx.md';
    const { reading, files } = setUp({
      baseline: true,
      state: false,
      rows: [mailRow('<a@x>')],
      listing: [
        { path: DOC, modifiedAt: CURSOR },
        { path: 'Chats/A/2026-12-18.md', modifiedAt: CURSOR },
        { path: '_archive/2026-12-17/x.md', modifiedAt: CURSOR },
        { path: 'OneDrive/Documents/gone.md', modifiedAt: CURSOR },
        { path: 'OneDrive/Documents/image.png', modifiedAt: CURSOR },
      ],
      texts: { [`${STORE}/${DOC}`]: docNote('Price 12') },
    });
    const summary = await reading(COLLECT);

    expect(summary.ok && [summary.value.baseline, summary.value.items, summary.value.packs]).toEqual([true, 0, []]);
    const hash = bodyHash(docNote('Price 12'));
    expect(files.written[`${READING}/hashes.jsonl`]).toBe(jsonLines([{ path: DOC, hash }]));
  });

  it('is a baseline with no hash when the store cannot be listed', async () => {
    const { reading, files } = setUp({ baseline: true, store: { failListWith: { kind: 'read-failed', path: STORE, message: 'no' } } });
    await reading(COLLECT);

    expect(files.written[`${READING}/hashes.jsonl`]).toBe('');
  });

  it('4.4.3 phase 2 makes packs only for the new items, and gives again each item that phase 1 did not read', async () => {
    const PHASE1 = `${HOME}/runs/2026-12-18T03-00-00Z`;
    const read = { ...carried(itemId('mail', '<a@x>'), 'Mailbox/threads/a/a.md'), carried: null, runs: 0, state: 'to-read', rule: null };
    const unread = { ...read, id: itemId('mail', '<b@x>'), title: 'B' };
    const CHAT = 'Chats/Team/2026-12-18.md';
    const { reading, itemsOf } = setUp({
      rows: [mailRow('<a@x>'), mailRow('<b@x>'), mailRow('<c@x>'), fileRow(CHAT, '2026-12-18T06:30:00.000Z'), fileRow('Calendar/old.md', '2026-12-18T03:00:00.000Z')],
      index: [indexLine('<a@x>'), indexLine('<b@x>'), indexLine('<c@x>')],
      listing: [
        { path: 'Mailbox/threads/a/a.md', modifiedAt: CURSOR },
        { path: `_archive/2026-12-18/${CHAT}`, modifiedAt: '2026-12-18T03:05:00.000Z' },
      ],
      texts: {
        [`${PHASE1}/reading/items.jsonl`]: jsonLines([read, unread]),
        [`${PHASE1}/reading/account.json`]: JSON.stringify({ run: '2026-12-18T03-00-00Z', baseline: false, packs: 1, rules: [], until: '2026-12-18T03:10:00.000Z' }),
        [`${PHASE1}/reading/read-01.jsonl`]: jsonLines([{ id: read.id, read: true, verdict: 'fyi', reason: 'news', quote: 'old text of the' }]),
        [`${STORE}/${CHAT}`]: chatNote([
          ['03:00', 'm1', 'from phase one'],
          ['06:30', 'm2', 'after phase one'],
        ]),
        [`${STORE}/_archive/2026-12-18/${CHAT}`]: chatNote([['03:00', 'm1', 'from phase one']]),
      },
      files: { folders: { [`${PHASE1}/reading`]: ['items.jsonl', 'account.json', 'read-01.jsonl'] } },
    });
    await reading(COLLECT, PHASE1);

    expect(itemsOf().map((item) => item.title)).toEqual(['B', 'Subject <c@x>', 'Project team']);
    expect(itemsOf()[2]?.text.includes('from phase one')).toBe(false);
  });

  it('stops phase 2 when phase 1 has no reading', async () => {
    const { reading } = setUp();

    expect(await reading(COLLECT, `${HOME}/runs/none`)).toEqual({
      ok: false,
      error: { step: 'reading', cause: 'no-earlier-reading', message: `no reading in ${HOME}/runs/none: run \`reading\` in phase 1 first` },
    });
  });

  it('4.4.4 after a prune, a changed document whose version is pruned is compared with the hash snapshot', async () => {
    const SAME = 'OneDrive/Documents/same.md';
    const OTHER = 'OneDrive/Documents/other.md';
    const [OLD_SAME, OLD_OTHER] = [bodyHash(docNote('Same text', '2026-01-01')), bodyHash(docNote('Old text'))];
    const [NEW_SAME, NEW_OTHER] = [bodyHash(docNote('Same text')), bodyHash(docNote('New text'))];
    const { reading, itemsOf, files } = setUp({
      rows: [fileRow(SAME), fileRow(OTHER)],
      texts: {
        [`${STORE}/${SAME}`]: docNote('Same text'),
        [`${STORE}/${OTHER}`]: docNote('New text'),
        [`${HOME}/${NOTES_HASH}`]: `${jsonLines([
          { path: SAME, hash: OLD_SAME },
          { path: OTHER, hash: OLD_OTHER },
        ])}bad\n`,
      },
    });
    await reading(COLLECT);

    expect(itemsOf().map((item) => [item.state, item.marks])).toEqual([
      ['to-read', [NOT_KEPT]],
      ['resave', []],
    ]);
    expect(files.written[`${READING}/hashes.jsonl`]).toBe(
      jsonLines([
        { path: SAME, hash: NEW_SAME },
        { path: OTHER, hash: NEW_OTHER },
      ])
    );
  });

  it('4.4.5 the notes of a first sync of a new source are not items: reading reads only the rows of changes', async () => {
    const { reading, itemsOf } = setUp({
      listing: [{ path: 'SharePoint sites/New/a.md', modifiedAt: '2026-12-18T06:00:00.000Z' }],
      texts: { [`${STORE}/SharePoint sites/New/a.md`]: '# A' },
    });
    await reading(COLLECT);

    expect(itemsOf()).toEqual([]);
  });
});

describe('reading: the stops', () => {
  it('stops with no collect file, with no changes of the run, or with a cursor that cannot be read', async () => {
    const noChanges = setUp({ texts: { [`${RUN}/changes-summary.json`]: undefined as unknown as string } });
    const badState = setUp({ texts: { [`${HOME}/state.json`]: '{}' } });

    const noCollect = await setUp().reading('work/none.json');
    expect(noCollect.ok).toBe(false);
    expect(await noChanges.reading(COLLECT)).toEqual({
      ok: false,
      error: { step: 'reading', cause: 'no-changes', message: `no ${RUN}/changes-summary.json: run \`changes\` first` },
    });
    const stateRead = await badState.reading(COLLECT);
    expect(stateRead.ok).toBe(false);
  });

  it('stops when the store cannot be listed, or when phase 1 cannot be read', async () => {
    const noList = setUp({ store: { failListWith: { kind: 'read-failed', path: STORE, message: 'cannot list' } } });
    const badPhase = setUp({ files: { failReadAt: [`${HOME}/runs/p1/reading/items.jsonl`] } });

    expect(await noList.reading(COLLECT)).toEqual({ ok: false, error: { step: 'reading', cause: 'read-failed', message: 'cannot list' } });
    const phaseRead = await badPhase.reading(COLLECT, `${HOME}/runs/p1`);
    expect(phaseRead.ok).toBe(false);
  });

  it('stops when a file of the reading folder cannot be written', async () => {
    const { reading } = setUp({ files: { failWriteAt: [`${READING}/items.jsonl`] } });

    const written = await reading(COLLECT);
    expect(written.ok).toBe(false);
  });
});
