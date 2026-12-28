import { describe, expect, it } from 'bun:test';
import { createWordsWorld, notes } from '../test-helpers/words-world.ts';

// The text that a program wrote.
const EARLIER = '2026-12-10T08:00:00Z';
const foundIn = async (text: string): Promise<ReadonlyArray<string>> => {
  const { found } = await createWordsWorld(notes(3, text)).refreshed();
  return found.map(({ word }) => word);
};
const SEGMENTS = ["UNH+1+ABCDEF:D:99B:UN'", "NAD+CZ+XQZ::92'", "LOC+9+XPQRS:139:6'", "TDT+20+1W+1++XLN:172'"].join('\n');

describe('the text of a program', () => {
  it.each([
    ['a message of codes', `the TFR is late\n${SEGMENTS}\nplease look\nat it today\nor tomorrow`],
    ['one code in a sentence', 'the TFR is late, see NAD+XQZ+ABX and XQZ:ABX and XQZ|ABX'],
    ['the name of a file of a program', 'the TFR is late, see ABX_20261212_XQZ.txt'],
    ['a row of values with no spaces', 'the TFR is late: XQZ,ABX,QRX and XQZ;ABX;QRX'],
    ['a list of codes, one on each line', 'the TFR is late\nXQZ\nABX 12\nQRX\n\nXPX'],
    ['the parts of such a message', 'the TFR is late, after the UNH and the NAD part'],
    ['a block of code', 'the TFR is late\n```text\nthe XQZ list\n```\nthanks'],
  ])('gives no words: %s', async (_what, text) => {
    expect(await foundIn(text)).toEqual(['TFR']);
  });

  it.each([
    ['the TFR,OKR lists', ['TFR', 'OKR']],
    ['the **TFR** and the _OKR_ list', ['TFR', 'OKR']],
    ['the "TFR", the (OKR) and the TFR/PMO: they are late', ['TFR', 'OKR', 'PMO']],
    ['XQZ\nABX\nQRX', ['XQZ', 'ABX', 'QRX']],
    ['see PQR#4500123, Re:TFR and Topic:OKR', ['PQR', 'TFR', 'OKR']],
    ['PQR:4500123 is late', ['PQR']],
    ['the TFR\n```\nthe OKR with no end', ['TFR', 'OKR']],
  ])('but a person can write so: %j', async (text, words) => {
    expect(await foundIn(text)).toEqual(words);
  });

  it('a note that is mostly codes gives no word at all', async () => {
    expect(await foundIn(`${SEGMENTS}\n${SEGMENTS}\nthe XQZ part`)).toEqual([]);
  });

  it('a word in the same line of each automatic mail comes behind the words of persons', async () => {
    const automatic = Object.fromEntries([1, 2, 3, 4].map((nr) => [`Mailbox/${nr}.md`, { text: `Message XQZ ${nr} was accepted`, at: '2026-12-18T08:00:00Z' }]));
    const persons = Object.fromEntries(['late', 'here', 'good'].map((word) => [`Chats/${word}.md`, { text: `the TFR is ${word}`, at: EARLIER }]));
    const { found } = await createWordsWorld({ ...automatic, ...persons }).refreshed();

    expect(found.map(({ word, notes: count }) => [word, count])).toEqual([
      ['TFR', 3],
      ['XQZ', 4],
    ]);
  });

  it('a word of the glossary stays while it is used, also as a part of such a message or only in codes', async () => {
    const world = createWordsWorld({ 'Chats/a.md': { text: 'MEA = Middle East Africa\nQRX = Quick Red Xylophone', at: EARLIER } });
    const row = { op: 'meaning', note: 'Chats/a.md' };
    await world.input({ ...row, word: 'MEA', meaning: 'Middle East Africa' }, { ...row, word: 'QRX', meaning: 'Quick Red Xylophone' });
    const later = createWordsWorld(notes(3, 'the MEA list is late\nNAD+QRX+92', '2027-03-30T08:00:00Z'), { now: '2027-04-01T12:00:00Z', texts: world.files.written });

    expect(await later.refreshed()).toMatchObject({ words: 2, left: 0, found: [] });
  });
});
