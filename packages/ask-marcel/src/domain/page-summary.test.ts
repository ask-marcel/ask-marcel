import { describe, expect, it } from 'bun:test';
import { LATER, pageOf, textWith } from '../test-helpers/week-world.ts';

// The summary is the only text of the agent at the start of a line on the first page, and it can hold the words of a mail.
const shown = (summary: string): string => {
  const above = pageOf({ items: LATER, text: textWith({}, { summary }) }).split('\n\n## Now\n', 1)[0] ?? '';
  return above.split('\n').at(-1) ?? '';
};

describe('the summary on the first page', () => {
  it('loses each sign at its start that makes a heading or opens a block of code', () => {
    for (const start of ['# ', '## ## ', '```', '``` ', '~~~~', '```\n', '``` ## ', '# ~~~ ### ']) {
      expect([start, shown(`${start}Paul asks for the offer.`)]).toEqual([start, 'Paul asks for the offer.']);
    }
  });

  it('keeps the number of an item, a short code and the signs inside the text', () => {
    for (const summary of ['#12 goes first.', '`paths` failed.', '~~Old~~ news.', 'Read ``` and # and ~~~ here.']) expect(shown(summary)).toBe(summary);
  });
});
