import { describe, expect, it } from 'bun:test';
import type { ReceiptLine } from './reading-receipt.ts';
import { outcomeOf, parseReceiptLines, quoteProblem } from './reading-receipt.ts';

const ITEM = { id: 'mail-1', text: 'Hello,\n\nPlease sign the offer before Friday, the 19th.\n\nRegards' };

const line = (more: Partial<ReceiptLine> = {}): ReceiptLine => ({
  id: 'mail-1',
  part: 1,
  read: true,
  verdict: 'action',
  reason: 'asks to sign',
  quote: 'please sign the offer',
  attachmentsNeeded: false,
  ...more,
});

describe('the receipt lines of a reader', () => {
  it('reads each JSON line with an id, with the part 1 when none is given', () => {
    const text = [
      '{"id":"mail-1","read":true,"verdict":"action","reason":"asks to sign","quote":"please sign the offer","attachments":"read-needed"}',
      '',
      '{"id":"doc-2","part":2,"read":false,"verdict":"maybe"}',
      'not json',
      '{"verdict":"fyi"}',
      '{"id":""}',
    ].join('\n');

    expect(parseReceiptLines(text)).toEqual([
      { id: 'mail-1', part: 1, read: true, verdict: 'action', reason: 'asks to sign', quote: 'please sign the offer', attachmentsNeeded: true },
      { id: 'doc-2', part: 2, read: false, verdict: '', reason: '', quote: '', attachmentsNeeded: false },
    ]);
  });
});

describe('the quote of a receipt line', () => {
  it('is found in the text with other case, spaces and marks', () => {
    expect(quoteProblem('Please  sign the OFFER, before friday', ITEM.text)).toBeUndefined();
  });

  it('is refused when it is not in the text, or when only a part of a word matches', () => {
    expect(quoteProblem('please sign the contract', ITEM.text)).toBe('the quote is not in the text of the item');
    expect(quoteProblem('lease sign the', ITEM.text)).toBe('the quote is not in the text of the item');
  });

  it('has 3 to 15 words', () => {
    expect(quoteProblem('sign the', ITEM.text)).toBe('the quote has 2 words, not 3 to 15');
    expect(quoteProblem(Array.from({ length: 16 }, () => 'word').join(' '), ITEM.text)).toBe('the quote has 16 words, not 3 to 15');
  });

  it('is found across a line end and two marks of the text', () => {
    expect(quoteProblem('hello please sign', ITEM.text)).toBeUndefined();
  });

  it('has no word when it has only marks, and can have 15 words', () => {
    const text = Array.from({ length: 15 }, (_, index) => `word${index}`).join(' ');

    expect([quoteProblem('!! --', ITEM.text), quoteProblem(text, text)]).toEqual(['the quote has 0 words, not 3 to 15', undefined]);
  });
});

describe('the outcome of an item', () => {
  it('is read with the verdict, the reason and the attachment flag of its line', () => {
    expect(outcomeOf(ITEM, [line({ attachmentsNeeded: true })], 6000)).toEqual({ read: true, verdict: 'action', reason: 'asks to sign', attachmentsNeeded: true });
  });

  it('is not read with no line, a line that says not read, no verdict, or a wrong quote', () => {
    const cases = [[], [line({ read: false })], [line({ verdict: '' })], [line({ quote: 'please sign the contract' })], [line({ id: 'other' })]];

    expect(cases.map((lines) => outcomeOf(ITEM, lines, 6000))).toEqual([
      { read: false, cause: 'no receipt line for the item' },
      { read: false, cause: 'the reader did not read the item' },
      { read: false, cause: 'the item has no verdict (action, decision, waiting, check, done, fyi)' },
      { read: false, cause: 'the item: the quote is not in the text of the item' },
      { read: false, cause: 'no receipt line for the item' },
    ]);
  });

  it('takes the last line of a part: a second reader that reads it again wins', () => {
    expect(outcomeOf(ITEM, [line({ read: false }), line()], 6000).read).toBe(true);
  });

  it('needs a valid line for each part, and gives the strongest verdict of the parts', () => {
    const big = { id: 'doc-1', text: 'alpha beta gamma delta\n\nepsilon zeta eta theta\n\niota kappa lambda mu' };
    const lines = [
      line({ id: 'doc-1', part: 1, verdict: 'fyi', quote: 'alpha beta gamma' }),
      line({ id: 'doc-1', part: 2, verdict: 'decision', reason: 'a choice', quote: 'zeta eta theta' }),
    ];

    expect(outcomeOf(big, lines, 4)).toEqual({ read: false, cause: 'no receipt line for part 3/3' });
    expect(outcomeOf(big, [...lines, line({ id: 'doc-1', part: 3, verdict: 'check', quote: 'kappa lambda mu' })], 4)).toEqual({
      read: true,
      verdict: 'decision',
      reason: 'a choice',
      attachmentsNeeded: false,
    });
  });

  it('asks for the attachments when the line of one part asks for them', () => {
    const two = { id: 'doc-1', text: 'alpha beta gamma delta\n\nepsilon zeta eta theta' };
    const lines = [line({ id: 'doc-1', part: 1, quote: 'alpha beta gamma', attachmentsNeeded: true }), line({ id: 'doc-1', part: 2, quote: 'zeta eta theta' })];

    expect(outcomeOf(two, lines, 4)).toEqual({ read: true, verdict: 'action', reason: 'asks to sign', attachmentsNeeded: true });
  });

  it('reads an item with an empty text by its one empty part, which no quote can match', () => {
    expect(outcomeOf({ id: 'mail-1', text: '' }, [line()], 6000)).toEqual({ read: false, cause: 'the item: the quote is not in the text of the item' });
  });
});
