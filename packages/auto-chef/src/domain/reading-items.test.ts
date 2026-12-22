import { describe, expect, it } from 'bun:test';
import type { ReadingItem } from './reading-items.ts';
import { itemId, packName, packsOf, packText, partsOf, wordsOf } from './reading-items.ts';

const words = (count: number, word = 'word'): string => Array.from({ length: count }, () => word).join(' ');

const item = (id: string, text: string, more: Partial<ReadingItem> = {}): ReadingItem => ({
  id,
  kind: 'mail',
  source: 'Mailbox/threads/a/a.md',
  title: 'Offer',
  at: '2026-12-18T08:05:00Z',
  text,
  attachments: [],
  marks: [],
  carried: null,
  runs: 0,
  ...more,
});

const LIMITS = { words: 100, items: 3, packs: 40 };

describe('the id of an item', () => {
  it('is the kind and the hash of the key, the same in each run', () => {
    expect(itemId('chat', 'Chats/A/2026-12-18.md')).toMatch(/^chat-[\da-f]{12}$/);
    expect(itemId('chat', 'x')).toBe(itemId('chat', 'x'));
    expect(itemId('chat', 'x')).not.toBe(itemId('chat', 'y'));
  });
});

describe('the words of a text', () => {
  it('counts no empty word for the spaces and the line ends at the start and the end, or for an empty text', () => {
    expect(wordsOf('  one two\n')).toBe(2);
    expect(wordsOf('\none\n\ntwo three ')).toBe(3);
    expect(wordsOf(' \n ')).toBe(0);
    expect(wordsOf('')).toBe(0);
  });
});

describe('the parts of a text', () => {
  it('are cut at the end of a paragraph, each at most the limit', () => {
    const text = [words(60, 'a'), words(30, 'b'), words(50, 'c')].join('\n\n');

    expect(partsOf(text, 100).map((part) => wordsOf(part))).toEqual([90, 50]);
  });

  it('cut a paragraph larger than the limit by its words', () => {
    expect(partsOf(words(250), 100).map((part) => wordsOf(part))).toEqual([100, 100, 50]);
  });

  it('join two paragraphs that fill the limit exactly, and split at a blank line with spaces', () => {
    expect(partsOf([words(50, 'a'), words(50, 'b')].join('\n\n'), 100).map((part) => wordsOf(part))).toEqual([100]);
    expect(partsOf('one\n  \ntwo', 10)).toEqual(['one\n\ntwo']);
  });

  it('keep a paragraph of the limit as it is, with its spaces, and count no word for a space at its start', () => {
    expect(partsOf('one  two', 2)).toEqual(['one  two']);
    expect(partsOf(' one two', 2)).toEqual([' one two']);
  });
});

describe('the reading packs', () => {
  it('hold at most the words and the items of a pack, in the order of the items', () => {
    const items = [item('a', words(60)), item('b', words(30)), item('c', words(20)), item('d', words(5)), item('e', words(5)), item('f', words(5)), item('g', words(5))];
    const { packs, overCap } = packsOf(items, LIMITS);

    expect(packs.map((pack) => [pack.number, pack.parts.map((part) => part.id).join('')])).toEqual([
      [1, 'ab'],
      [2, 'cde'],
      [3, 'fg'],
    ]);
    expect(overCap).toEqual([]);
  });

  it('cut an item too large for one pack into parts, each in its own pack', () => {
    const { packs } = packsOf([item('big', words(250))], LIMITS);

    expect(packs.map((pack) => pack.parts.map((part) => `${part.id} ${part.part}/${part.parts} ${wordsOf(part.text)}`))).toEqual([
      ['big 1/3 100'],
      ['big 2/3 100'],
      ['big 3/3 50'],
    ]);
  });

  it('give an item with an empty text one empty part', () => {
    expect(packsOf([item('empty', '')], LIMITS).packs[0]?.parts).toEqual([{ id: 'empty', part: 1, parts: 1, text: '' }]);
  });

  it('stop at the cap of packs, and carry each item with a part after it, whole', () => {
    const items = [item('a', words(100)), item('b', words(100)), item('c', words(150)), item('d', words(100))];
    const { packs, overCap } = packsOf(items, { ...LIMITS, packs: 3 });

    expect(packs.map((pack) => pack.parts.map((part) => `${part.id}${part.part}`).join(','))).toEqual(['a1', 'b1']);
    expect(overCap.map((one) => one.id)).toEqual(['c', 'd']);
  });

  it('drop a pack that holds only parts of an item over the cap', () => {
    const items = [item('a', words(100)), item('c', words(150))];
    const { packs, overCap } = packsOf(items, { ...LIMITS, packs: 2 });

    expect([packs.map((pack) => pack.number), overCap.map((one) => one.id)]).toEqual([[1], ['c']]);
  });
});

describe('the text of a pack', () => {
  it('gives each part with its id, kind, part, source, what, time, attachments and marks, and tells the reader its receipt file', () => {
    const one = item('mail-1', 'Please sign the offer.', { attachments: ['offer.pdf (120 KB)'], carried: '2026-12-17T07-00-00Z', marks: ['edited'] });
    const text = packText(packName(3), { number: 3, parts: [{ id: 'mail-1', part: 1, parts: 1, text: 'Please sign the offer.' }] }, new Map([['mail-1', one]]));

    expect(text.split('\n')).toEqual([
      '# Reading pack-03',
      '',
      'Read each item in full, each part. Write one line for each part in `read-03.jsonl`.',
      '',
      '## mail-1 · mail · part 1/1',
      '',
      '- Source: Mailbox/threads/a/a.md',
      '- What: Offer',
      '- Time: 2026-12-18T08:05:00Z',
      '- Attachments (listed, not in this pack): offer.pdf (120 KB)',
      '- Carried from the run 2026-12-17T07-00-00Z: no reader read it before.',
      '- edited',
      '',
      'Please sign the offer.',
      '',
    ]);
  });

  it('leaves out a part whose item it does not know', () => {
    expect(packText('pack-01', { number: 1, parts: [{ id: 'x', part: 1, parts: 1, text: 't' }] }, new Map())).not.toContain('## x');
    expect(packText('pack-01', { number: 1, parts: [{ id: 'x', part: 1, parts: 1, text: 't' }] }, new Map()).split('\n')).toEqual([
      '# Reading pack-01',
      '',
      'Read each item in full, each part. Write one line for each part in `read-01.jsonl`.',
      '',
    ]);
  });

  it('gives no attachment line and no carried line to an item with none, and each attachment of an item', () => {
    const plain = item('mail-1', 'Text');
    const two = item('mail-2', 'Text', { attachments: ['a.pdf (1 KB)', 'b.pdf (2 KB)'] });
    const text = packText(
      'pack-01',
      {
        number: 1,
        parts: [
          { id: 'mail-1', part: 1, parts: 1, text: 'Text' },
          { id: 'mail-2', part: 1, parts: 1, text: 'Text' },
        ],
      },
      new Map([
        ['mail-1', plain],
        ['mail-2', two],
      ])
    );

    expect(text.split('\n').filter((line) => line.startsWith('- '))).toEqual([
      '- Source: Mailbox/threads/a/a.md',
      '- What: Offer',
      '- Time: 2026-12-18T08:05:00Z',
      '- Source: Mailbox/threads/a/a.md',
      '- What: Offer',
      '- Time: 2026-12-18T08:05:00Z',
      '- Attachments (listed, not in this pack): a.pdf (1 KB); b.pdf (2 KB)',
    ]);
  });
});
