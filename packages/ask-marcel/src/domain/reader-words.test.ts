import { describe, expect, it } from 'bun:test';
import { cutWords, readerWords } from './reader-words.ts';

describe('the words that the owner reads', () => {
  it('counts the words of a line, and no bar, no dash and no mark of a table', () => {
    expect(readerWords('Send the offer before 17:00')).toBe(5);
    expect(readerWords('| Id | Do |\n|---|---|\n| #12 | Send the **new** offer - today |')).toBe(8);
    expect(readerWords('  \n ')).toBe(0);
  });

  it('counts the name of a link, and never its address, also an address with spaces', () => {
    expect(readerWords('([draft](https://example.test/a/b), [context](.marcel/my context/a.md))')).toBe(2);
    expect(readerWords('[the old offer](https://example.test) and [this](x)')).toBe(5);
  });

  it('counts the words of a text with no spaces between them', () => {
    expect(readerWords('请在下午五点之前发送报价')).toBe(7);
    expect(readerWords('明日までに見積もりを送る')).toBeGreaterThan(3);
    expect(readerWords('ส่งใบเสนอราคาวันนี้')).toBeGreaterThan(2);
    expect(readerWords('Contoso 请发送报价')).toBe(4);
  });
});

describe('a text that is cut to a number of words', () => {
  it('stays as it is up to the limit, and says with three dots that words are missing', () => {
    expect(cutWords('Send the offer today', 4)).toBe('Send the offer today');
    expect(cutWords('Send the offer today', 3)).toBe('Send the offer…');
    expect(cutWords('Send - the offer', 2)).toBe('Send - the…');
    expect(cutWords('', 0)).toBe('');
  });

  it('closes bold text that the cut opened', () => {
    expect(cutWords('Send **the new offer** today', 2)).toBe('Send **the**…');
    expect(cutWords('Send **the** new offer', 3)).toBe('Send **the** new…');
  });

  it('never cuts inside a link: the link is whole, or it is not there', () => {
    expect(cutWords('Read [the new offer](https://example.test/a) today', 3)).toBe('Read…');
    expect(cutWords('Read [the offer](https://example.test/a) today', 3)).toBe('Read [the offer](https://example.test/a)…');
  });

  it('cuts a text with no spaces between two words', () => {
    const cut = cutWords('请在下午五点之前发送报价', 3);

    expect(cut.endsWith('…')).toBe(true);
    expect(readerWords(cut)).toBe(3);
    expect('请在下午五点之前发送报价').toStartWith(cut.slice(0, -1));
  });
});
