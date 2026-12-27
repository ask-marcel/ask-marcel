import { describe, expect, it } from 'bun:test';
import { createFilesFake } from '../test-helpers/files-fake.ts';
import { createStoreFake } from '../test-helpers/store-fake.ts';
import { createWordsWorld, notes, NOW, STORE } from '../test-helpers/words-world.ts';
import { refreshWords } from './words.ts';

const foundIn = async (text: string): Promise<ReadonlyArray<string>> => {
  const { found } = await createWordsWorld(notes(3, text)).refreshed();
  return found.map(({ word }) => word);
};
const meaningIn = async (text: string): Promise<string | null | undefined> => {
  const { found } = await createWordsWorld(notes(3, text)).refreshed();
  return found[0]?.meaning;
};

describe('which words are special', () => {
  it.each([
    ['the TFR is late', ['TFR']],
    ['our R&D team', ['R&D']],
    ['all TFRs are late', ['TFR']],
    ['the K8 and the Q4', []],
    ['the SK8 plan', ['SK8']],
    ['the SK82 plan', ['SK82']],
    ['the DevOps team', ['DevOps']],
    ['about project Falcon', ['Falcon']],
    ['das Projekt Adler und le projet Aigle', ['Adler', 'Aigle']],
    ['the project plan is a project for all', []],
    ['the subproject Falcon', []],
    ['the ÉTÉ list', ['ÉTÉ']],
    ['the ABCDEFGHIJKL list', ['ABCDEFGHIJKL']],
    ['the QA list', ['QA']],
    ['about project  Falcon', ['Falcon']],
    ['the project eBay', ['eBay']],
    ['our R&D&I team', ['R&D&I']],
    ['the ABsx list and the ABCsX list', ['ABCsX']],
    ['the McTFRs list', ['McTFRs']],
    ['  TFR   OKR   PMO  ', ['TFR', 'OKR', 'PMO']],
    ['TFR OKR are kept', ['TFR', 'OKR']],
  ])('%s', async (text, words) => {
    expect(await foundIn(text)).toEqual(words);
  });

  it.each([
    ['a word that everybody knows', 'a PDF from the CEO in the EU on my iPhone'],
    ['a normal word', 'Hello Jane, the report of Monday'],
    ['an address of a page or a mail', 'see https://contoso.example/TFR and TFR@contoso.example'],
    ['a link of a note', 'the [report](files/TFR.pdf) is here'],
    ['code', 'run `TFR` now'],
    ['a mark of the program', '<!-- TFR -->'],
    ['a line in capital letters', 'PLEASE READ THE TFR TODAY'],
    ['a code with many digits', 'order AB123'],
    ['a very long word', 'ABCDEFGHIJKLM'],
    ['one letter', 'plan B'],
  ])('leaves out %s', async (_what, text) => {
    expect(await foundIn(text)).toEqual([]);
  });

  it.each([
    ['openings of marks with no end', '<!--'.repeat(50_000)],
    ['openings of links with no end', ']('.repeat(100_000)],
    ['one long line', 'a '.repeat(200_000)],
  ])('reads %s in a short time', async (_what, odd) => {
    const start = performance.now();

    expect(await foundIn(`the TFR is late\n${odd}`)).toEqual(['TFR']);
    expect(performance.now() - start).toBeLessThan(4000);
  });

  it.each([
    ['<!-- a mark\nof two lines with OKR --> the TFR', ['TFR']],
    ['see [a](OKR)\nand the TFR', ['TFR']],
    ['the AB&CDE and room 1A', ['AB&CDE']],
    ['AB cd EF gh', ['AB', 'EF']],
  ])('%j', async (text, found) => {
    expect(await foundIn(text)).toEqual(found);
  });

  it('a mark or a link with no end is text', async () => {
    expect(await foundIn('see <!-- the TFR')).toEqual(['TFR']);
    expect(await foundIn('see [a](the TFR\nand the OKR)')).toEqual(['TFR', 'OKR']);
  });

  it('a line between two rules inside the text is text', async () => {
    expect(await foundIn('Hello\n---\nthe TFR\n---\nthe OKR')).toEqual(['TFR', 'OKR']);
  });

  it('leaves out the first lines of the program in a note', async () => {
    expect(await foundIn('---\nid: TFR\n---\nthe OKR list')).toEqual(['OKR']);
  });

  it('three words in capital letters are no line of capital letters', async () => {
    expect(await foundIn('TFR OKR PMO')).toEqual(['TFR', 'OKR', 'PMO']);
  });
});

describe('the full form in a note', () => {
  it.each([
    ['the Technical File Review (TFR) is late', 'Technical File Review'],
    ['the TFR (Technical File Review) is late', 'Technical File Review'],
    ['see the Terms of Fair Return (TFR)', 'Terms of Fair Return'],
    ['our Research and Development (R&D)', 'Research and Development'],
    ['the TFR (see the file) is late', null],
    ['the TFR is late', null],
    ['Technical File\nReview (TFR)', null],
    ['a TFR (one) and the  Technical  File Review (TFR), as in TFR (two)', 'Technical File Review'],
    ['the list (TFR) of the Technical File Review (TFR)', 'Technical File Review'],
    ['the TFR (the technical file review)', null],
    ['the (TFR) list', null],
    ['the TFR (Technical `x` File [Review](a.pdf))', null],
  ])('%s', async (text, meaning) => {
    expect(await meaningIn(text)).toBe(meaning);
  });

  it('comes from any of the notes', async () => {
    const world = createWordsWorld({ ...notes(2, 'the TFR'), 'Chats/a.md': { text: 'Technical File Review (TFR)', at: '2026-12-10T08:00:00Z' } });

    expect(await world.refreshed()).toMatchObject({ found: [{ word: 'TFR', notes: 3, note: 'Mailbox/0.md', meaning: 'Technical File Review' }] });
  });
});

describe('which notes count', () => {
  it('a word in two notes is not enough', async () => {
    expect(await createWordsWorld(notes(2, 'the TFR and the TFR')).refreshed()).toMatchObject({ notes: 2, found: [] });
  });

  it('only notes of the last 14 days, and only notes', async () => {
    const world = createWordsWorld({
      ...notes(1, 'the TFR'),
      'Calendar/first.md': { text: 'the TFR', at: '2026-12-06T00:00:01Z' },
      'Mailbox/old.md': { text: 'the TFR', at: '2026-12-05T23:59:59Z' },
      'Mailbox/_meta/messages.jsonl': { text: 'the TFR', at: NOW },
      'Notes/a.md': { text: 'the TFR', at: NOW },
    });

    expect(await world.refreshed()).toMatchObject({ notes: 2, found: [] });
  });

  it('the most used words come first, at most 20', async () => {
    const letters = [...'ABCDEFGHIJKLMNOPQRSTU'];
    const seeded = { ...notes(3, letters.map((letter) => `the X${letter}X`).join('\n')), 'Chats/a.md': { text: 'the XUX', at: NOW } };
    const { found } = await createWordsWorld(seeded).refreshed();

    expect(found).toHaveLength(20);
    expect(found.slice(0, 2).map(({ word }) => word)).toEqual(['XUX', 'XAX']);
  });

  it('reads at most 1,500 notes, the newest ones', async () => {
    const old = notes(3, 'the OLD word', '2026-12-10T08:00:00Z', 'Chats');

    expect(await createWordsWorld({ ...old, ...notes(1500, 'the TFR') }).refreshed()).toMatchObject({ notes: 1500, found: [{ word: 'TFR', notes: 1500 }] });
  });

  it('a source that the owner left out, or a note that is gone, stops nothing', async () => {
    const { deps, files } = createWordsWorld(notes(4, 'the TFR'));
    const texts = Object.fromEntries(Object.entries(files.written).filter(([path]) => !path.endsWith('/3.md')));
    const outputs = { [`${STORE}/Mailbox`]: [0, 1, 2, 3].map((nr) => ({ path: `${nr}.md`, modifiedAt: NOW })) };
    const store = createStoreFake({ outputs, missingFolders: [`${STORE}/Chats`, `${STORE}/Calendar`] });
    const seeded = Object.fromEntries([0, 1, 2].map((nr) => [`${STORE}/Mailbox/${nr}.md`, 'the TFR']));

    expect(await refreshWords({ ...deps, store, files: createFilesFake({ texts: { ...texts, ...seeded } }) })).toMatchObject({
      value: { notes: 4, found: [{ word: 'TFR', notes: 3 }] },
    });
  });
});
