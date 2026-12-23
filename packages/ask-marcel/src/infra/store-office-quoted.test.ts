import { afterAll, describe, expect, it } from 'bun:test';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createOfficeStore } from './store-office.ts';

const root = mkdtempSync(path.join(tmpdir(), 'ask-marcel-quoted-'));
const note = path.join(root, 'offer.md');

afterAll(() => rmSync(root, { recursive: true, force: true }));

const MARKER = '<!-- decant:quoted-part -->';
const DATA = 'from s.lee@example.com · to owner@example.com · folder Inbox';
const IDS = 'message_id `AAMk-1` · internet_message_id `<a1@mail>` · web_link `https://mail.example.com/1`';
const CHAIN = ['**From:** Alex Kim', '**Sent:** Monday', '', '> ## The earlier offer', 'The price is 10.'];

// A thread note with one message: its section holds these lines below the heading.
const textOf = async (...lines: ReadonlyArray<string>): Promise<unknown> => {
  writeFileSync(note, ['---', 'subject: Offer', '---', '', '# Offer', '', '## 2026-11-29 09:00 — Sam Lee to Owner', '', ...lines, ''].join('\n'));
  return createOfficeStore().readMessageText(note, 1);
};

describe('the own text of a message, in the old and the new form of an ask-marcel-office-sync note', () => {
  it('ends at the line where ask-marcel-office-sync says that the quoted part starts', async () => {
    expect(await textOf(DATA, '', 'I agree.', '', 'Sam', '', MARKER, '', ...CHAIN)).toEqual({ ok: true, value: 'I agree.\n\nSam' });
  });

  it('ends at the marker also when the program that wrote the note has a different name', async () => {
    expect(await textOf(DATA, '', 'I agree.', '', '<!-- ask-marcel-office-sync:quoted-part -->', '', ...CHAIN)).toEqual({ ok: true, value: 'I agree.' });
  });

  it('is empty for a forward that has only a quoted part', async () => {
    expect(await textOf(DATA, '', IDS, '', MARKER, '', ...CHAIN)).toEqual({ ok: true, value: '' });
  });

  it('is the full section in the old form, which has no marker line', async () => {
    expect(await textOf(DATA, '', 'I agree.', '', 'Sam')).toEqual({ ok: true, value: 'I agree.\n\nSam' });
  });

  it('keeps a sentence that only names the marker', async () => {
    expect(await textOf(DATA, '', `The line ${MARKER} starts it.`, '', 'Sam')).toEqual({ ok: true, value: `The line ${MARKER} starts it.\n\nSam` });
  });

  it('does not hold the line of ids that ask-marcel-office-sync writes below the data line', async () => {
    expect(await textOf(DATA, '', IDS, '', 'I agree.')).toEqual({ ok: true, value: 'I agree.' });
    expect(await textOf(IDS, '', 'I agree.')).toEqual({ ok: true, value: 'I agree.' });
  });

  it('keeps a line of ids that the sender wrote in the text', async () => {
    expect(await textOf(DATA, '', IDS, '', 'See this:', '', IDS)).toEqual({ ok: true, value: `See this:\n\n${IDS}` });
    expect(await textOf(DATA, '', IDS, '', 'from here on, it works.')).toEqual({ ok: true, value: 'from here on, it works.' });
  });
});
