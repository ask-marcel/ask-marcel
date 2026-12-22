import { describe, expect, it } from 'bun:test';
import { textChanges } from './text-changes.ts';

const lines = (count: number, word: string): ReadonlyArray<string> => Array.from({ length: count }, (_, index) => `${word} ${index + 1}`);

describe('the changed lines of a document', () => {
  it('finds no change in the same text, also with other spaces at the end of a line', () => {
    expect(textChanges('# Offer\n\nPrice: 12', '# Offer  \n\nPrice: 12')).toEqual({ same: true, text: '' });
  });

  it('gives each changed line with 3 lines before and after it, and the heading above it', () => {
    const before = ['# Offer', '', '## Prices', ...lines(10, 'line')].join('\n');
    const after = ['# Offer', '', '## Prices', ...lines(10, 'line')].join('\n').replace('line 6', 'line 6 changed');

    expect(textChanges(before, after)).toEqual({
      same: false,
      text: ['@@ ## Prices', '  line 3', '  line 4', '  line 5', '+ line 6 changed', '- line 6', '  line 7', '  line 8', '  line 9'].join('\n'),
    });
  });

  it('gives two groups for two changes far apart, and each new and each removed line', () => {
    const before = [...lines(20, 'line')];
    const after = ['new first', ...lines(20, 'line').filter((line) => line !== 'line 15')];

    expect(textChanges(before.join('\n'), after.join('\n')).text).toBe(
      [
        '@@ (start of the document)',
        '+ new first',
        '  line 1',
        '  line 2',
        '  line 3',
        '',
        '@@ (start of the document)',
        '  line 12',
        '  line 13',
        '  line 14',
        '- line 15',
        '  line 16',
        '  line 17',
        '  line 18',
      ].join('\n')
    );
  });

  it('gives lines added at the end, and lines removed at the end', () => {
    expect(textChanges('a\nb', 'a\nb\nc').text).toBe('@@ (start of the document)\n  a\n  b\n+ c');
    expect(textChanges('a\nb\nc', 'a\nb').text).toBe('@@ (start of the document)\n  a\n  b\n- c');
  });

  it('gives a very large changed part as removed and new lines, with no line comparison', () => {
    const before = lines(2100, 'old').join('\n');
    const after = lines(2100, 'new').join('\n');
    const text = textChanges(before, after).text.split('\n');

    expect([text.filter((line) => line.startsWith('- ')).length, text.filter((line) => line.startsWith('+ ')).length]).toEqual([2100, 2100]);
  });
});
