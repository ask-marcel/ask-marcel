import { describe, expect, it } from 'bun:test';
import type { DigestCounts } from './digest.ts';
import { renderDigest } from './digest.ts';

const digestOf = (counts: Partial<DigestCounts>): string => renderDigest({ since: '2026-12-21T09:00:00.000Z', news: 0, owner: 0, ...counts }, []);

describe('the words "Nothing new." in the digest', () => {
  it('stand there when each count is zero', () => {
    expect(digestOf({})).toContain('\nNothing new.\n');
  });

  it.each<[string, Partial<DigestCounts>]>([
    ['one new To Do list', { newLists: [{ name: 'Garden', open: 1 }] }],
    ['one item that came a second time', { again: new Map([['Teams/Sales', 1]]) }],
    ['one corrected day', { corrected: 1 }],
  ])('do not stand beside one piece of news and %s', (_, counts) => {
    expect(digestOf({ news: 1, ...counts })).not.toContain('Nothing new.');
  });
});
