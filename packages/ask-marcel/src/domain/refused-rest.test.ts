import { describe, expect, it } from 'bun:test';
import { COMPLETE, parseFirstCopy } from './first-copy.ts';
import { copyNewsOf, firstCopyLines, withFirstCopy } from './first-copy-view.ts';

const DAYS = ['2026-11-28', '2026-11-29', '2026-11-30'];
const run = { startedAt: '2026-12-01T08:00:00.000Z', pending: '' };

describe('a list that Microsoft refuses for good', () => {
  it('the plan and the digest name the other channels of a team or the other libraries of a site, and not the whole of it', () => {
    const parts = [{ name: 'Deals', reason: 'HTTP 429' }];
    const sources = [
      { kind: 'team', name: 'Sales', unlisted: true, refused: DAYS, parts },
      { kind: 'site', name: 'Offers', unlisted: true, refused: DAYS, parts },
      { kind: 'site', name: 'Archive', refused: DAYS },
    ];
    const copy = parseFirstCopy(JSON.stringify({ sources })) ?? COMPLETE;

    const news = copyNewsOf(copy, { awaited: [], refused: [] }, run, true);

    const names = ['the other channels of Sales', 'the other libraries of Offers', 'Archive'];
    expect(firstCopyLines(news).at(-1)).toStartWith(`- **No access: ${names.join(', ')}.** `);
    const digest = withFirstCopy('# Changes', news, false);
    expect(digest.split('\n').filter((line) => line.includes('refuses it for good'))).toEqual(names.map((name) => expect.stringContaining(`- ${name}: Microsoft`)));
  });
});
