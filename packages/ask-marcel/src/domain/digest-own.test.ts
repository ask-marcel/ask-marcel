import { describe, expect, it } from 'bun:test';
import { renderDigest } from './digest.ts';

const AT = '2026-12-21T09:00:00.000Z';

describe('an item that the run wrote and that can have a later change', () => {
  it('has a mark on its line in the digest, and each other file has none', () => {
    const file = { source: 'file', group: 'news', kind: 'changed', at: AT } as const;
    const digest = renderDigest({ since: AT, news: 2, owner: 0 }, [
      { ...file, path: 'Planner/Card.md', maybeOwn: true },
      { ...file, path: 'Planner/Other.md' },
    ]);

    expect(digest).toContain(`- ${AT} changed file: Planner/Card.md (the last run wrote this item: look for a later change)\n`);
    expect(digest).toContain(`- ${AT} changed file: Planner/Other.md\n`);
  });
});
