import { describe, expect, it } from 'bun:test';
import { createWordsWorld, notes } from '../test-helpers/words-world.ts';

// The limits of the rules: one step more or less gives another answer.
const EARLIER = '2026-12-10T08:00:00Z';
const foundIn = async (text: string): Promise<ReadonlyArray<string>> => {
  const { found } = await createWordsWorld(notes(3, text)).refreshed();
  return found.map(({ word }) => word);
};
const times = (count: number, line: string): string => Array.from({ length: count }, () => line).join('\n');

const meaningIn = async (text: string, word = 'TFR'): Promise<string | null | undefined> => {
  const { found } = await createWordsWorld({ ...notes(3, `the ${word} is late`), 'Chats/a.md': { text, at: EARLIER } }).refreshed();
  return found.find((one) => one.word === word)?.meaning;
};

describe('what is the text of a program', () => {
  it.each([
    ['a block between single signs', 'the TFR\n`\nthe XQZ\n`', ['TFR']],
    ['a word at the end of a block', 'the TFR\n```\ncode\n```XQZ', ['TFR']],
    ['a block with no end, at the start', '```TFR\nthe OKR', ['TFR', 'OKR']],
    ['a line that only starts with the sign', '`TFR!\nthe OKR\n`PMO!', ['TFR', 'OKR', 'PMO']],
    ['a line that starts with the sign and goes on', '` see TFR\nthe OKR\n` see PMO', ['TFR', 'OKR', 'PMO']],
    ['a line that only ends with the sign', 'the TFR`\nthe OKR\nthe PMO`', ['TFR', 'OKR', 'PMO']],
    ['two codes with digits and a colon', 'the TFR is late, see A1X:B2Y', ['TFR']],
    ['a colon after a word with small letters', 'see my-PO:TFR', ['PO', 'TFR']],
    ['the short signs of a reply', 'FW:TFR and AW:OKR', ['TFR', 'OKR']],
    ['a code that ends like a reply', 'the TFR is late, see XRE:ABX', ['TFR']],
    ['three short lines after a sentence', 'hello there\nTFR\nOKR\nPMO\nthanks a lot', ['TFR', 'OKR', 'PMO']],
  ])('%s', async (_what, text, words) => {
    expect(await foundIn(text)).toEqual(words);
  });

  it.each([
    ['five lines that are half codes', times(5, 'the TFR XQZ+ABX NAD+CZ'), []],
    ['four of them', times(4, 'the TFR XQZ+ABX NAD+CZ'), ['TFR']],
    ['five of them with more spaces', times(5, '  the   TFR   XQZ+ABX NAD+CZ'), []],
    ['five of them between empty lines', times(6, 'the TFR XQZ+ABX NAD+CZ\n   \n   '), []],
    ['five long lines with one code in each', times(5, 'the TFR list of today is in XQZ+ABX now'), ['TFR']],
    ['five lines of codes in ten', `${times(5, 'NAD+CZ+XQZ')}\n${times(5, 'the TFR is late')}`, []],
    ['five lines of codes in eleven', `${times(5, 'NAD+CZ+XQZ')}\n${times(6, 'the TFR is late')}`, ['TFR']],
  ])('a whole note: %s', async (_what, text, words) => {
    expect(await foundIn(text)).toEqual(words);
  });

  it.each([
    ['the TFR is late, ask kim@contoso.example', ['TFR']],
    ['the TFR`x`OKR', ['TFR', 'OKR']],
  ])('the words beside an address and beside code stay: %s', async (text, words) => {
    expect(await foundIn(text)).toEqual(words);
  });

  it('a longer number makes no other line', async () => {
    const automatic = Object.fromEntries([1, 10, 100, 1000].map((nr) => [`Mailbox/${nr}.md`, { text: `Message XQZ ${nr} was accepted`, at: '2026-12-18T08:00:00Z' }]));
    const persons = Object.fromEntries(['late', 'here', 'good'].map((word) => [`Chats/${word}.md`, { text: `the TFR is ${word}`, at: EARLIER }]));

    expect(await createWordsWorld({ ...automatic, ...persons }).refreshed()).toMatchObject({ found: [{ word: 'TFR' }, { word: 'XQZ' }] });
  });

  it('the named note is the newest in which a person wrote the word, and only such notes count', async () => {
    const world = createWordsWorld({ 'Chats/new.md': { text: 'NAD+TFR+92 is in', at: '2026-12-19T08:00:00Z' }, ...notes(3, 'the TFR is late') });

    expect(await world.refreshed()).toMatchObject({ found: [{ word: 'TFR', notes: 3, note: 'Mailbox/0.md' }] });
  });
});

describe('what is the meaning of a word', () => {
  it.each([
    ['**TFR** – technical file review', 'technical file review'],
    ['technical file review ( TFR )', 'technical file review'],
    ['TFR = technical file of the review', 'technical file of the review'],
    ['Hello Kim, I have a new question on our work of today: technical file review (TFR)', 'technical file review'],
    ['Technical File Review "TFR"', 'Technical File Review'],
  ])('found: %s', async (text, meaning) => {
    expect(await meaningIn(text)).toBe(meaning);
  });

  it.each([
    ['the TFR, and XTFR (technical file review)'],
    ['technical file review of (TFR)'],
    ['technical file review, or a TFR'],
    ['Kim Lee Ann said They find rules, TFR'],
    ['Technical File Review\nthe TFR is late'],
  ])('not found: %s', async (text) => {
    expect(await meaningIn(text)).toBeNull();
  });

  it('the word itself is no part of its meaning', async () => {
    expect(await meaningIn('Technical File TFT', 'TFT')).toBeNull();
  });

  it('a word of Arabic counts as one word between the two', async () => {
    const world = createWordsWorld({ 'Chats/a.md': { text: 'TFR هو اختصار لعبارة مراجعة الملف الفني', at: EARLIER } });

    expect(await world.input({ op: 'meaning', word: 'TFR', meaning: 'مراجعة الملف الفني', note: 'Chats/a.md' })).toMatchObject({ value: { done: 1 } });
  });
});
