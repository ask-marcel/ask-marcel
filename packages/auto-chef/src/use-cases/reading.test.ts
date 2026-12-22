import { describe, expect, it } from 'bun:test';
import { CHANGED_LINES, NEW_DOCUMENT } from '../domain/reading-cut.ts';
import { WORKSPACE, STORE, COLLECT, READING, words, fileRow, setUp, chatNote, docNote } from '../test-helpers/reading-setup.ts';

describe('reading: chat, document and plugin items (4.1)', () => {
  const CHAT = 'Chats/Project team/2026-12-18.md';

  it('4.1.7 a chat with 40 new messages gives the 40 messages with time, author and id, and none before the cursor', async () => {
    const old = [['07:00', 'old', 'before the cursor']] as const;
    const fresh = Array.from({ length: 40 }, (_, index) => [`09:${String(index).padStart(2, '0')}`, `m${index}`, `message ${index}`] as const);
    const { reading, itemsOf } = setUp({
      rows: [fileRow(CHAT)],
      listing: [
        { path: CHAT, modifiedAt: '2026-12-18T06:00:00.000Z' },
        { path: `_archive/2026-12-18/${CHAT}`, modifiedAt: '2026-12-17T07:00:00.000Z' },
      ],
      texts: { [`${STORE}/${CHAT}`]: chatNote([...old, ...fresh]), [`${STORE}/_archive/2026-12-18/${CHAT}`]: chatNote(old) },
    });
    await reading(COLLECT);
    const [item] = itemsOf();

    expect([item?.kind, item?.title, (item?.text.match(/message_id/g) ?? []).length, item?.text.includes('before the cursor')]).toEqual(['chat', 'Project team', 40, false]);
    expect(item?.text).toContain('### 09:39 · A Person\n\nmessage_id `m39`\n\nmessage 39');
  });

  it('4.1.8 an edited chat message gives its new text, marked edited', async () => {
    const { reading, itemsOf } = setUp({
      rows: [fileRow(CHAT)],
      listing: [{ path: `_archive/2026-12-18/${CHAT}`, modifiedAt: '2026-12-17T07:00:00.000Z' }],
      texts: { [`${STORE}/${CHAT}`]: chatNote([['07:00', 'm1', 'Price is 12']]), [`${STORE}/_archive/2026-12-18/${CHAT}`]: chatNote([['07:00', 'm1', 'Price is 10']]) },
    });
    await reading(COLLECT);

    expect(itemsOf().map((item) => [item.text.includes('Price is 12'), item.marks])).toEqual([[true, ['Edited messages (new text, same id): m1']]]);
  });

  it('4.1.9 a chat day note with no version before gives each message', async () => {
    const { reading, itemsOf } = setUp({
      rows: [fileRow(CHAT)],
      texts: {
        [`${STORE}/${CHAT}`]: chatNote([
          ['08:00', 'm1', 'one'],
          ['08:01', 'm2', 'two'],
        ]),
      },
    });
    await reading(COLLECT);

    expect(itemsOf()[0]?.text.match(/message_id/g) ?? []).toHaveLength(2);
  });

  const DOC = 'OneDrive/Documents/Offer.docx.md';

  it('4.1.10 a document with a new last_modified and the same body is a re-save, and no reader gets it', async () => {
    const { reading, files } = setUp({
      rows: [fileRow(DOC)],
      listing: [{ path: `_archive/2026-12-18/${DOC}`, modifiedAt: '2026-12-17T06:00:00.000Z' }],
      texts: { [`${STORE}/${DOC}`]: docNote('Price 12'), [`${STORE}/_archive/2026-12-18/${DOC}`]: docNote('Price 12', '2026-12-17') },
    });
    const summary = await reading(COLLECT);

    expect(summary.ok && [summary.value.resaves, summary.value.toRead, summary.value.packs]).toEqual([1, 0, []]);
    expect(files.written[`${READING}/account.json`]).toContain('"resaves": 1');
  });

  it('4.1.11 a document with 12 changed lines in a long text gives the 12 lines, 3 lines around each group, and the section title', async () => {
    const before = ['# Terms', ...Array.from({ length: 2000 }, (_, index) => `line ${index}`)];
    const after = before.map((line, index) => (index >= 1001 && index <= 1012 ? `${line} changed` : line));
    const { reading, itemsOf } = setUp({
      rows: [fileRow(DOC)],
      listing: [{ path: `_archive/2026-12-18/${DOC}`, modifiedAt: '2026-12-17T06:00:00.000Z' }],
      texts: { [`${STORE}/${DOC}`]: docNote(after.join('\n')), [`${STORE}/_archive/2026-12-18/${DOC}`]: docNote(before.join('\n'), '2026-12-17') },
    });
    await reading(COLLECT);
    const lines = (itemsOf()[0]?.text ?? '').split('\n');

    expect([
      lines[0],
      lines.filter((line) => line.startsWith('+ ')).length,
      lines.filter((line) => line.startsWith('- ')).length,
      lines.filter((line) => line.startsWith('  ')).length,
    ]).toEqual(['@@ # Terms', 12, 12, 6]);
    expect(itemsOf()[0]?.marks).toEqual([CHANGED_LINES]);
  });

  it('4.1.12 a new document with no version and no hash gives the full text, in parts when it is too large for one pack', async () => {
    const { reading, itemsOf } = setUp({ rows: [fileRow(DOC)], texts: { [`${STORE}/${DOC}`]: docNote(words(9000)) } });
    const summary = await reading(COLLECT);

    expect([itemsOf()[0]?.marks, summary.ok ? summary.value.packs.length : 0]).toEqual([[NEW_DOCUMENT], 2]);
  });

  it('4.1.13 an item of 15,000 words is in 3 parts, in 3 packs', async () => {
    const { reading, files } = setUp({ rows: [fileRow(DOC)], texts: { [`${STORE}/${DOC}`]: docNote(words(15_000)) } });
    const summary = await reading(COLLECT);

    expect(summary.ok ? summary.value.packs.length : 0).toBe(3);
    expect([1, 2, 3].map((part) => (files.written[`${READING}/pack-0${part}.md`] ?? '').includes(`part ${part}/3`))).toEqual([true, true, true]);
  });

  it('4.1.14 a transcript that a plugin wrote after the cursor is one plugin item, read whole', async () => {
    const { reading, itemsOf } = setUp({
      rows: [
        { source: 'plugin', group: 'news', kind: 'changed', plugin: 'transcripts', path: 'call.md', at: '2026-12-18T06:00:00Z' },
        { source: 'plugin', group: 'news', plugin: 'unknown', path: 'x.md', at: 'x' },
      ],
      texts: { [`${WORKSPACE}/data/transcripts/call.md`]: '  We agreed on the price.  ' },
    });
    await reading(COLLECT);

    expect(itemsOf().map((item) => [item.kind, item.source, item.title, item.text])).toEqual([
      ['plugin', `${WORKSPACE}/data/transcripts/call.md`, 'transcripts: call.md', 'We agreed on the price.'],
    ]);
  });

  it('leaves out a note or a plugin output that is not there now', async () => {
    const { reading, itemsOf } = setUp({ rows: [fileRow(DOC), { source: 'plugin', group: 'news', plugin: 'transcripts', path: 'gone.md', at: '2026-12-18T06:00:00Z' }] });
    await reading(COLLECT);

    expect(itemsOf()).toEqual([]);
  });

  it('cuts the sections of a group inbox thread and a channel post, and reads an archived copy that fails as no version', async () => {
    const GROUP = 'Group inboxes/Sales/threads/t/t.md';
    const POST = 'Teams/Ops/General/post.md';
    const { reading, itemsOf } = setUp({
      rows: [fileRow(GROUP), fileRow(POST)],
      listing: [{ path: `_archive/2026-12-18/${GROUP}`, modifiedAt: '2026-12-17T06:00:00.000Z' }],
      texts: {
        [`${STORE}/${GROUP}`]: '# Offer\n\n## 2026-12-18 09:00 — B\n\nnew offer',
        [`${STORE}/${POST}`]: '# Post\n\n### 2026-12-17 06:00 · A\n\nold\n\n### 2026-12-18 06:00 · B\n\nnew reply',
      },
      files: { failReadAt: [`${STORE}/_archive/2026-12-18/${GROUP}`] },
    });
    await reading(COLLECT);

    expect(itemsOf().map((item) => [item.kind, item.text])).toEqual([
      ['channel', '### 2026-12-18 06:00 · B\n\nnew reply'],
      ['group-mail', '## 2026-12-18 09:00 — B\n\nnew offer'],
    ]);
  });
});
