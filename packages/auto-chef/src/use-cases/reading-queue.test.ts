import { describe, expect, it } from 'bun:test';
import { itemId } from '../domain/reading-items.ts';
import { jsonLines } from '../domain/reading-sources.ts';
import { UNREAD } from './reading.ts';
import { WORKSPACE, HOME, STORE, COLLECT, READING, CURSOR, RULES, words, mailRow, fileRow, indexLine, setUp, carried } from '../test-helpers/reading-setup.ts';

describe('reading: the order of the items and the cap', () => {
  it('puts the items by kind, then the oldest source first, with the items of one source together', async () => {
    const { reading, itemsOf } = setUp({
      rows: [
        fileRow('Calendar/2026-12-19 Weekly.md', '2026-12-18T05:00:00.000Z'),
        mailRow('<new@x>', { at: '2026-12-18T06:30:00Z' }),
        mailRow('<b2@x>', { at: '2026-12-18T06:20:00Z' }),
        mailRow('<b1@x>', { at: '2026-12-18T06:10:00Z' }),
      ],
      index: [
        indexLine('<new@x>', { note: 'Mailbox/threads/a/a.md' }),
        indexLine('<b1@x>', { note: 'Mailbox/threads/b/b.md' }),
        indexLine('<b2@x>', { note: 'Mailbox/threads/b/b.md', position: '2/2' }),
      ],
      texts: { [`${STORE}/Calendar/2026-12-19 Weekly.md`]: '# Weekly' },
    });
    await reading(COLLECT);

    expect(itemsOf().map((item) => item.title)).toEqual(['Subject <b1@x>', 'Subject <b2@x>', 'Subject <new@x>', '2026-12-19 Weekly.md']);
  });

  it('4.4.6 after a holiday with 3,000 changes, reads up to 40 packs and carries the rest, oldest first', async () => {
    const rows = Array.from({ length: 3000 }, (_, index) => mailRow(`<m${index}@x>`, { at: new Date(Date.parse('2026-12-01T00:00:00Z') + index * 60_000).toISOString() }));
    const { reading, itemsOf } = setUp({
      rows,
      index: rows.map((row, index) => indexLine(String(row['key']), { note: `Mailbox/threads/t${index}/t.md` })),
      store: { messageTexts: Object.fromEntries(rows.map((_, index) => [`${STORE}/Mailbox/threads/t${index}/t.md#1`, words(300)])) },
    });
    const summary = await reading(COLLECT);
    const items = itemsOf();

    expect(summary.ok && [summary.value.packs.length, summary.value.toRead, summary.value.overCap]).toEqual([40, 800, 2200]);
    expect([items[0]?.title, items[799]?.title, items[799]?.state, items[800]?.state]).toEqual(['Subject <m0@x>', 'Subject <m799@x>', 'to-read', 'over-cap']);
  });
});

describe('reading: the skip rules (4.2)', () => {
  const RULE_FILE = '| Kind | Match | Value | Why |\n|---|---|---|---|\n| mail | from | noreply@example.com | notifications |\n| chat | chat | Bot | a bot |';

  it('4.2.1 a rule skips the 12 mails of a sender: no reader gets them, and the account counts them with the rule', async () => {
    const rows = Array.from({ length: 12 }, (_, index) => mailRow(`<n${index}@x>`));
    const { reading, files } = setUp({ rows, index: rows.map((row) => indexLine(String(row['key']), { from_email: 'NoReply@example.com' })), texts: { [RULES]: RULE_FILE } });
    const summary = await reading(COLLECT);
    const account = JSON.parse(files.written[`${READING}/account.json`] ?? '{}');

    expect(summary.ok && [summary.value.skipped, summary.value.packs]).toEqual([12, []]);
    expect(account.rules).toEqual([
      { rule: 'mail | from | noreply@example.com', count: 12 },
      { rule: 'chat | chat | Bot', count: 0 },
    ]);
  });

  it('skips a chat by its name, a document by its path and a plugin output by the plugin', async () => {
    const rules = `${RULE_FILE}\n| document | path starts | OneDrive/Archive/ | old |\n| plugin | plugin | transcripts | not news |`;
    const { reading, itemsOf } = setUp({
      rows: [
        fileRow('Chats/Bot/2026-12-18.md'),
        fileRow('OneDrive/Archive/a.md'),
        { source: 'plugin', group: 'news', plugin: 'transcripts', path: 'c.md', at: '2026-12-18T06:00:00Z' },
      ],
      texts: { [RULES]: rules },
    });
    await reading(COLLECT);

    expect(itemsOf().map((item) => [item.state, item.rule])).toEqual([
      ['skipped', 'chat | chat | Bot'],
      ['skipped', 'plugin | plugin | transcripts'],
      ['skipped', 'document | path starts | OneDrive/Archive/'],
    ]);
  });

  it('4.2.2 with no rule, a newsletter goes to a reader', async () => {
    const { reading } = setUp({ rows: [mailRow('<news@x>')], index: [indexLine('<news@x>', { from_email: 'letter@news.example.com' })] });
    const summary = await reading(COLLECT);

    expect(summary.ok && [summary.value.toRead, summary.value.skipped]).toEqual([1, 0]);
  });

  it('4.2.3 a wrong rule file stops reading with the line and the cause, and nothing is written', async () => {
    const { reading, files } = setUp({ rows: [mailRow('<a@x>')], texts: { [RULES]: '| Kind | Match | Value | Why |\n|---|---|---|---|\n| mails | from | a@example.com | x |' } });
    const summary = await reading(COLLECT);

    expect(summary).toEqual({
      ok: false,
      error: {
        step: 'reading',
        cause: 'invalid-reading-rules',
        message:
          'reading-rules.md: line 3: the kind "mails" is not a kind (mail, group-mail, chat, channel, calendar, task, document, plugin, other). Correct the file: `check` shows each line.',
      },
    });
    expect(Object.keys(files.written)).toEqual([]);
  });

  it('stops when the rule file cannot be read', async () => {
    const { reading } = setUp({ files: { failReadAt: [RULES] } });

    expect(await reading(COLLECT)).toEqual({ ok: false, error: { step: 'reading', cause: 'read-failed', message: `cannot read ${RULES}` } });
  });
});

describe('reading: the carry-over (4.3)', () => {
  it('4.3.4 the 4 items not read on Monday are the first items of pack 1, marked carried', async () => {
    const old = ['c1', 'c2', 'c3', 'c4'].map((id) => carried(id, `Mailbox/threads/${id}/${id}.md`));
    const { reading, files, itemsOf } = setUp({
      rows: [mailRow('<new@x>')],
      index: [indexLine('<new@x>')],
      listing: old.map((item) => ({ path: item.source, modifiedAt: CURSOR })),
      texts: { [`${HOME}/${UNREAD}`]: jsonLines(old) },
      store: { messageTexts: { [`${STORE}/Mailbox/threads/<new@x>/<new@x>.md#1`]: 'new' } },
    });
    const summary = await reading(COLLECT);
    const pack = files.written[`${READING}/pack-01.md`] ?? '';

    expect(itemsOf().map((item) => item.id)).toEqual(['c1', 'c2', 'c3', 'c4', itemId('mail', '<new@x>')]);
    expect([summary.ok && summary.value.carried, pack.indexOf('## c1') < pack.indexOf('<new@x>'), pack.includes('Carried from the run 2026-12-16T07-00-00Z')]).toEqual([
      4,
      true,
      true,
    ]);
  });

  it('4.3.5 a carried item whose note a prune deleted is lost: pruned, and in no pack', async () => {
    const { reading, itemsOf } = setUp({
      texts: { [`${HOME}/${UNREAD}`]: jsonLines([carried('c1', 'Chats/Old/2026-11-01.md', 'chat'), carried('p1', `${WORKSPACE}/data/transcripts/old.md`, 'plugin')]) },
      files: { missing: [`${WORKSPACE}/data/transcripts/old.md`] },
    });
    const summary = await reading(COLLECT);

    expect(itemsOf().map((item) => [item.id, item.state])).toEqual([
      ['c1', 'lost-pruned'],
      ['p1', 'lost-pruned'],
    ]);
    expect(summary.ok && [summary.value.lostPruned, summary.value.packs]).toEqual([2, []]);
  });

  it('keeps a carried item when a new row gives the same item again', async () => {
    const id = itemId('mail', '<a@x>');
    const { reading, itemsOf } = setUp({
      rows: [mailRow('<a@x>')],
      index: [indexLine('<a@x>')],
      listing: [{ path: 'Mailbox/threads/<a@x>/<a@x>.md', modifiedAt: CURSOR }],
      texts: { [`${HOME}/${UNREAD}`]: jsonLines([carried(id, 'Mailbox/threads/<a@x>/<a@x>.md')]) },
    });
    await reading(COLLECT);

    expect(itemsOf().map((item) => [item.id, item.carried])).toEqual([[id, '2026-12-16T07-00-00Z']]);
  });
});
