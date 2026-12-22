import { describe, expect, it } from 'bun:test';
import { itemsOf, jsonLines } from '../domain/reading-sources.ts';
import { createFilesFake } from '../test-helpers/files-fake.ts';
import { RULES_SEEN, readingCloseWrites } from './reading-close.ts';
import { NOTES_HASH, UNREAD } from './reading.ts';

const HOME = 'work/.auto-chef';
const RUN = `${HOME}/runs/2026-12-18T07-00-00Z`;
const READING = `${RUN}/reading`;
const AT = '2026-12-18T07:30:00.000Z';
const RULE = 'mail | from | a@example.com';

const ITEM = {
  id: 'mail-1',
  kind: 'mail',
  source: 'Mailbox/threads/a/a.md',
  title: 'Offer',
  at: '2026-12-18T06:00:00Z',
  text: 'Please sign the offer before Friday.',
  attachments: [],
  marks: [],
  carried: null,
  runs: 0,
  state: 'to-read',
  rule: null,
};

describe('the reading files that done writes', () => {
  it('carry each item not read, join the new hashes to the old ones, and keep the first time of each rule', async () => {
    const files = createFilesFake({
      texts: {
        [`${READING}/items.jsonl`]: jsonLines([ITEM]),
        [`${READING}/account.json`]: JSON.stringify({ run: '2026-12-18T07-00-00Z', baseline: false, packs: 1, rules: [{ rule: RULE, count: 0 }], until: AT }),
        [`${READING}/hashes.jsonl`]: jsonLines([{ path: 'b.md', hash: '3' }]),
        [`${HOME}/${NOTES_HASH}`]: jsonLines([
          { path: 'a.md', hash: '1' },
          { path: 'b.md', hash: '2' },
        ]),
        [`${HOME}/${RULES_SEEN}`]: JSON.stringify({ [RULE]: { firstSeen: '2026-10-01T00:00:00Z', lastHit: '2026-11-01T00:00:00Z' } }),
      },
    });
    const writes = await readingCloseWrites(files, HOME, RUN, AT);
    const byPath = new Map(writes.ok ? writes.value : []);

    expect(itemsOf(byPath.get(`${HOME}/${UNREAD}`) ?? '').map((item) => [item.id, item.carried, item.runs])).toEqual([['mail-1', '2026-12-18T07-00-00Z', 1]]);
    expect(byPath.get(`${HOME}/${NOTES_HASH}`)).toBe(
      jsonLines([
        { path: 'a.md', hash: '1' },
        { path: 'b.md', hash: '3' },
      ])
    );
    expect(JSON.parse(byPath.get(`${HOME}/${RULES_SEEN}`) ?? '{}')).toEqual({ [RULE]: { firstSeen: '2026-10-01T00:00:00Z', lastHit: '2026-11-01T00:00:00Z' } });
  });

  it('are none for a run with no reading', async () => {
    expect(await readingCloseWrites(createFilesFake(), HOME, RUN, AT)).toEqual({ ok: true, value: [] });
  });
});
