import { describe, expect, it } from 'bun:test';
import { nextRulesSeen, quietRules, rulesSeenOf } from './rules-seen.ts';

const A = 'mail | from | a@example.com';
const B = 'chat | chat | Bot';

describe('the record of the skip rules', () => {
  it('reads each rule with its first time and its last hit, and leaves out a wrong entry', () => {
    const seen = rulesSeenOf(JSON.stringify({ [A]: { firstSeen: '2026-11-01T00:00:00Z', lastHit: '2026-11-10T00:00:00Z' }, [B]: { firstSeen: '2026-12-01T00:00:00Z' }, bad: 3 }));

    expect(seen.entries().toArray()).toEqual([
      [A, { firstSeen: '2026-11-01T00:00:00Z', lastHit: '2026-11-10T00:00:00Z' }],
      [B, { firstSeen: '2026-12-01T00:00:00Z', lastHit: null }],
    ]);
  });

  it('keeps the first time, moves the last hit when the rule skipped an item, and drops a rule that is gone', () => {
    const seen = rulesSeenOf(JSON.stringify({ [A]: { firstSeen: '2026-11-01T00:00:00Z', lastHit: null }, gone: { firstSeen: '2026-11-01T00:00:00Z' } }));
    const at = '2026-12-18T07:10:00.000Z';

    expect(
      JSON.parse(
        nextRulesSeen(
          seen,
          [
            { rule: A, count: 2 },
            { rule: B, count: 0 },
          ],
          at
        )
      )
    ).toEqual({
      [A]: { firstSeen: '2026-11-01T00:00:00Z', lastHit: at },
      [B]: { firstSeen: at, lastHit: null },
    });
    const hit = rulesSeenOf(JSON.stringify({ [A]: { firstSeen: 'x', lastHit: 'y' } }));
    expect(JSON.parse(nextRulesSeen(hit, [{ rule: A, count: 0 }], at))).toEqual({
      [A]: { firstSeen: 'x', lastHit: 'y' },
    });
  });
});

describe('4.2.5 a rule that skips nothing', () => {
  it('is a warning when it skipped nothing in 30 days, counted from its first time when it never did', () => {
    const seen = rulesSeenOf(
      JSON.stringify({
        [A]: { firstSeen: '2026-10-01T00:00:00Z', lastHit: '2026-11-10T00:00:00Z' },
        [B]: { firstSeen: '2026-12-01T00:00:00Z' },
        old: { firstSeen: '2026-10-01T00:00:00Z' },
      })
    );

    expect(quietRules(seen, [A, B, 'old', 'new'], new Date('2026-12-18T07:00:00Z'))).toEqual([A, 'old']);
  });
});

describe('a rule that skipped nothing for exactly 30 days', () => {
  it('is not a warning yet', () => {
    const seen = rulesSeenOf(JSON.stringify({ [A]: { firstSeen: '2026-10-01T00:00:00Z', lastHit: '2026-11-18T07:00:00Z' } }));

    expect(quietRules(seen, [A], new Date('2026-12-18T07:00:00Z'))).toEqual([]);
  });
});
