import { describe, expect, it } from 'bun:test';
import { itemId } from '../domain/reading-items.ts';
import { MAIL_TEXT_MISSING, noOwnText } from './reading-build.ts';
import { STORE, COLLECT, READING, CURSOR, words, mailRow, indexLine, setUp } from '../test-helpers/reading-setup.ts';

describe('reading: mail items (4.1)', () => {
  it('4.1.1 a new mail from a person is one mail item with the own text of its section, and a reader gets it', async () => {
    const { reading, itemsOf, files } = setUp({
      rows: [mailRow('<a@x>')],
      index: [indexLine('<a@x>', { position: '2/2', attachments: ['offer.pdf'] })],
      listing: [{ path: 'Mailbox/threads/<a@x>/_attachments/1/offer.pdf', modifiedAt: CURSOR, bytes: 2048 }],
      store: { messageTexts: { [`${STORE}/Mailbox/threads/<a@x>/<a@x>.md#2`]: 'Please sign the offer.' } },
    });
    const summary = await reading(COLLECT);

    expect(summary.ok && [summary.value.items, summary.value.toRead, summary.value.packs]).toEqual([1, 1, [`${READING}/pack-01.md`]]);
    expect(itemsOf().map((item) => [item.id, item.kind, item.text, item.attachments])).toEqual([[itemId('mail', '<a@x>'), 'mail', 'Please sign the offer.', ['offer.pdf (2 KB)']]]);
    expect(files.written[`${READING}/pack-01.md`]).toContain('Please sign the offer.');
  });

  it('4.1.2 a mail received during the collect, before the new cursor, is an item, and no pack text speaks of the cursor', async () => {
    const { reading, files } = setUp({
      rows: [mailRow('<late@x>', { at: '2026-12-18T07:05:00Z' })],
      index: [indexLine('<late@x>')],
      store: { messageTexts: { [`${STORE}/Mailbox/threads/<late@x>/<late@x>.md#1`]: 'Can you call me?' } },
    });
    const summary = await reading(COLLECT);
    const pack = files.written[`${READING}/pack-01.md`] ?? '';

    expect([summary.ok && summary.value.toRead, pack.includes('Can you call me?'), /cursor/i.test(pack)]).toEqual([1, true, false]);
  });

  it('4.1.3 a long mail goes to the reader whole: all 900 words', async () => {
    const { reading, files } = setUp({
      rows: [mailRow('<long@x>')],
      index: [indexLine('<long@x>')],
      store: { messageTexts: { [`${STORE}/Mailbox/threads/<long@x>/<long@x>.md#1`]: `${words(899)} end` } },
    });
    await reading(COLLECT);

    expect((files.written[`${READING}/pack-01.md`] ?? '').includes(`${words(899)} end`)).toBe(true);
  });

  it('a forward with no own text gives the reader a program text with its subject, so that a reader can read it and ask for a check', async () => {
    const { reading, itemsOf } = setUp({
      rows: [mailRow('<fw@x>', { subject: 'FW: Offer' })],
      index: [indexLine('<fw@x>')],
      store: { messageTexts: { [`${STORE}/Mailbox/threads/<fw@x>/<fw@x>.md#1`]: '  \n' } },
    });
    await reading(COLLECT);

    expect(itemsOf().map((item) => [item.text, item.marks])).toEqual([[noOwnText('FW: Offer'), []]]);
    expect(noOwnText('FW: Offer')).toBe('No own text: the new words of this mail are only in its quoted part, which the store does not keep. Subject: FW: Offer');
  });

  it('a mail whose text or index line is missing is still an item, marked, so that it cannot pass the receipt', async () => {
    const { reading, itemsOf } = setUp({ rows: [mailRow('<gone@x>'), mailRow('<noindex@x>')], index: [indexLine('<gone@x>')] });
    await reading(COLLECT);

    expect(itemsOf().map((item) => [item.text, item.marks])).toEqual([
      ['', [MAIL_TEXT_MISSING]],
      ['', [MAIL_TEXT_MISSING]],
    ]);
  });
});
