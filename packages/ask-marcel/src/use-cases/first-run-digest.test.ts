import { describe, expect, it } from 'bun:test';
import { BASELINE_DIGEST } from '../domain/digest.ts';
import { bookOf } from '../test-helpers/backup-world.ts';
import { createFilesFake } from '../test-helpers/files-fake.ts';
import { firstRunDigest } from './first-run-digest.ts';

const digestWith = async (items?: string): Promise<string> =>
  firstRunDigest(createFilesFake({ texts: items === undefined ? {} : { 'work/.marcel/items.json': items } }), 'work/.marcel');

describe('the digest of a first run', () => {
  it('says what can be missed when items are here already, as after a restore', async () => {
    const digest = await digestWith(bookOf([1, 'open', 'Ask Fabrikam for the price']));

    expect(digest).toStartWith(BASELINE_DIGEST);
    expect(digest).toContain('a backup was put back, or an earlier first run stopped');
    expect(digest).toContain('no run looks at the mail between its day and those 14 days by itself. Tell the owner.');
  });

  it.each([
    ['no items', undefined],
    ['an empty list', bookOf()],
    ['a file that cannot be read', '{'],
  ])('is as before with %s', async (_why, items) => {
    expect(await digestWith(items)).toBe(BASELINE_DIGEST);
  });
});
