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

  it('takes an address with a pair of brackets as a part of its link', () => {
    expect(readerWords('[the signed offer](https://example.test/a (copy 12).pdf) today')).toBe(4);
    expect(readerWords('(see [offer](https://example.test/a(12)b(copy).pdf)) today')).toBe(3);
  });

  it('counts the words of a text with no spaces between them', () => {
    expect(readerWords('请在下午五点之前发送报价')).toBe(7);
    expect(readerWords('明日までに見積もりを送る')).toBeGreaterThan(3);
    expect(readerWords('ส่งใบเสนอราคาวันนี้')).toBeGreaterThan(2);
    expect(readerWords('Contoso 请发送报价')).toBe(4);
    expect(readerWords('[紧急]请今天发送(附件)')).toBe(5);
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

  it('never cuts inside a link whose address has a pair of brackets', () => {
    const link = '[the signed offer of the year](https://example.test/a (copy 12).pdf)';

    expect(cutWords(`one two ${link} three four five`, 5)).toBe('one two…');
    expect(cutWords(`one two ${link} three four five`, 8)).toBe(`one two ${link}…`);
    expect(cutWords('[发送报价](https://example.test/a (copy 12).pdf) 今天', 1)).toBe('…');
  });

  it('keeps a link whole also when its name has no spaces between its words, and cuts text in brackets as any other', () => {
    expect(cutWords('[发送报价](https://example.test/a) 今天', 2)).toBe('[发送报价](https://example.test/a)…');
    expect(cutWords('[发送报价](https://example.test/a) 今天', 1)).toBe('…');
    expect(cutWords('(发送报价)', 1)).toBe('(发送…');
    expect(cutWords('[发送报价', 1)).toBe('[发送…');
  });

  it('keeps the spaces between the words that stay', () => {
    expect(cutWords('Send  the\noffer today', 3)).toBe('Send  the\noffer…');
  });

  it('cuts a text with no spaces between two words', () => {
    const cut = cutWords('请在下午五点之前发送报价', 3);

    expect(cut.endsWith('…')).toBe(true);
    expect(readerWords(cut)).toBe(3);
    expect('请在下午五点之前发送报价').toStartWith(cut.slice(0, -1));
  });
});
