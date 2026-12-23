import { afterAll, describe, expect, it } from 'bun:test';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createOfficeStore } from './store-office.ts';

const root = mkdtempSync(path.join(tmpdir(), 'ask-marcel-headings-'));
const file = path.join(root, 'launch.md');

afterAll(() => rmSync(root, { recursive: true, force: true }));

const idLine = (n: number): string => `message_id \`AAMk-${n}\` · internet_message_id \`<m${n}@mail.example.com>\` · web_link \`https://mail.example.com/${n}\``;

// The lines that ask-marcel-office-sync 0.3.0 writes for these four mails. It puts `> ` before a heading of the quoted
// part, and leaves a heading of the own text as it is. The last mail is a draft with no sender.
const HEAD_1 = ['## 2026-12-01 02:00 — Sam Lee to Alex Owner', '', 'from s.lee@example.com · to owner@example.com · folder Inbox'];
const TEXT_1 = ['Hello,', '', '# Launch plan', '', 'We start on Monday.', '', '## Budget', '', 'The budget is 40.', '', '## 2026-12-08 10:00 — Kick-off', '', 'All teams join.'];
const HEAD_2 = ['## 2026-12-01 03:00 — Alex Owner to Sam Lee', '', 'from owner@example.com · to s.lee@example.com · folder Sent Items'];
const QUOTED_2 = ['<!-- ask-marcel-office-sync:quoted-part -->', '', '**From:** Sam Lee  ', '', '> ## Budget', '', 'The budget is 40.'];
const HEAD_3 = ['## 2026-12-01 04:00 — Sam Lee to Alex Owner', '', 'from s.lee@example.com · to owner@example.com · folder Inbox'];
const TEXT_3 = ['Thanks.', '', '## Next steps', '', 'Call me.'];
const HEAD_4 = ['## 2026-12-01 05:00 — Unknown sender to Sam Lee', '', 'to s.lee@example.com · folder Drafts · not sent'];
const TEXT_4 = ['Hello Sam,', '', '## Answer', '', 'I call at 3.'];

const write = (...blocks: ReadonlyArray<string | ReadonlyArray<string>>): void =>
  writeFileSync(file, `${['---\nsubject: Launch\nmessage_count: 4\n---', '# Launch', ...blocks.map((block) => [block].flat().join('\n'))].join('\n\n')}\n`);

const textAt = async (position: number, messageId?: string): Promise<unknown> => {
  const read = await createOfficeStore().readMessageText(file, position, messageId);
  return read.ok ? read.value : read.error.kind;
};

describe('the own text of a message when a mail has headings in its text', () => {
  it('keeps the headings in the mail that has them, and gives each later mail its own text', async () => {
    write(HEAD_1, idLine(1), TEXT_1, HEAD_2, idLine(2), 'I agree.', QUOTED_2, HEAD_3, idLine(3), TEXT_3, HEAD_4, idLine(4), TEXT_4);

    expect(await textAt(1, 'AAMk-1')).toBe(TEXT_1.join('\n'));
    expect(await textAt(2, 'AAMk-2')).toBe('I agree.');
    expect(await textAt(3, 'AAMk-3')).toBe(TEXT_3.join('\n'));
    expect(await textAt(4, 'AAMk-4')).toBe(TEXT_4.join('\n'));
    expect(await textAt(5, 'AAMk-5')).toBe('not-found');
  });

  it('gives the same text by the position alone', async () => {
    write(HEAD_1, idLine(1), TEXT_1, HEAD_2, idLine(2), 'I agree.', QUOTED_2, HEAD_3, idLine(3), TEXT_3, HEAD_4, idLine(4), TEXT_4);

    expect([await textAt(1), await textAt(2), await textAt(3), await textAt(4), await textAt(5)]).toEqual([
      TEXT_1.join('\n'),
      'I agree.',
      TEXT_3.join('\n'),
      TEXT_4.join('\n'),
      'not-found',
    ]);
  });

  it('takes the section with the id when the position names another one, and the position when no section has the id', async () => {
    write(HEAD_1, idLine(1), TEXT_1, HEAD_2, idLine(2), 'I agree.');

    expect(await textAt(1, 'AAMk-2')).toBe('I agree.');
    expect(await textAt(2, 'AAMk-moved')).toBe('I agree.');
    expect(await textAt(2, '')).toBe('I agree.');
  });

  it('reads an older note that has a data line and no line of ids', async () => {
    write(HEAD_1, TEXT_1, HEAD_2, 'I agree.', HEAD_4, TEXT_4);

    expect([await textAt(1, 'AAMk-1'), await textAt(2), await textAt(3), await textAt(4)]).toEqual([TEXT_1.join('\n'), 'I agree.', TEXT_4.join('\n'), 'not-found']);
  });

  it('reads the oldest notes, which have only the headings', async () => {
    write('## 2026-12-01 02:00 — Sam Lee to Alex Owner', 'Hello,', '## Budget', 'The budget is 40.', '## 0000-00-00 00:00 — Alex Owner to Sam Lee', 'to be clear, I agree.');

    expect([await textAt(1), await textAt(2), await textAt(3)]).toEqual(['Hello,\n\n## Budget\n\nThe budget is 40.', 'to be clear, I agree.', 'not-found']);
  });

  it('ends a mail at the next one also when only one of the two has a line of ids', async () => {
    write(HEAD_1, idLine(1), 'Hello.', HEAD_2, 'I agree.', HEAD_3, idLine(3), TEXT_3);

    expect([await textAt(1), await textAt(2), await textAt(3)]).toEqual(['Hello.', 'I agree.', TEXT_3.join('\n')]);
  });

  it('reads a post of a group inbox, whose line of ids has one id', async () => {
    write(
      '## 2026-12-01 02:00 — Sam Lee',
      'from s.lee@example.com',
      'message_id `g1|t1|p1`',
      '## Agenda',
      'Bring a cake.',
      '## 2026-12-01 03:00 — Sam Lee',
      'from s.lee@example.com',
      'message_id `g1|t1|p2`',
      'Fine.'
    );

    expect([await textAt(1, 'g1|t1|p1'), await textAt(2, 'g1|t1|p2')]).toEqual(['## Agenda\n\nBring a cake.', 'Fine.']);
  });
});
