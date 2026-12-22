import { describe, expect, it } from 'bun:test';
import { attachmentLine, mailFactsOf } from './mail-facts.ts';

describe('the facts of a mail from the message index', () => {
  it('give the note, the position, the address of the sender and the attachments, by the key of the mail', () => {
    const index = [
      JSON.stringify({ internet_message_id: '<a@x>', message_id: 'g1', note: 'Mailbox/threads/t/t.md', position: '2/3', from_email: 'a@example.com', attachments: ['offer.pdf'] }),
      JSON.stringify({ message_id: 'g2', note: 'Mailbox/threads/u/u.md', position: 'x' }),
      JSON.stringify({ note: 'no key' }),
      'not json',
    ].join('\n');
    const facts = mailFactsOf(index);

    expect(facts.entries().toArray()).toEqual([
      ['<a@x>', { note: 'Mailbox/threads/t/t.md', position: 2, fromEmail: 'a@example.com', attachments: ['offer.pdf'] }],
      ['g2', { note: 'Mailbox/threads/u/u.md', position: 0, fromEmail: '', attachments: [] }],
    ]);
  });
});

describe('the line of an attachment', () => {
  const files = [
    { path: 'Mailbox/threads/t/_attachments/offer.pdf', bytes: 122_880 },
    { path: 'Mailbox/threads/t/_attachments/tiny.txt', bytes: 10 },
    { path: 'Mailbox/threads/t/_attachments/nosize.txt' },
    { path: 'Mailbox/threads/other/_attachments/form.pdf', bytes: 2048 },
  ];

  it('gives the name and the size from the attachments folder of the thread', () => {
    expect(['offer.pdf', 'tiny.txt', 'nosize.txt', 'form.pdf'].map((name) => attachmentLine(name, files, 'Mailbox/threads/t'))).toEqual([
      'offer.pdf (120 KB)',
      'tiny.txt (1 KB)',
      'nosize.txt (size not known)',
      'form.pdf (size not known)',
    ]);
  });
});
