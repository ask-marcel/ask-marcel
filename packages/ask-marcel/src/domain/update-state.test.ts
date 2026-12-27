import { describe, expect, it } from 'bun:test';
import type { Release } from './release-name.ts';
import type { UpdateState } from './update-state.ts';
import { isCheckDue, localDay, NEW_STATE, newerThan, noticeOf, stateOf, toldOf } from './update-state.ts';

const [TEST_1, TEST_2, TEST_3] = ['test-1' as Release, 'test-2' as Release, 'test-3' as Release];
const TODAY = '2026-12-27';
const knowing = (more: Partial<UpdateState>): UpdateState => ({ ...NEW_STATE, checkedOn: TODAY, triedOn: TODAY, newest: TEST_2, ...more });

describe('when the owner hears about a new version', () => {
  it('a newer version is told, and the same or an older one is not', () => {
    expect(noticeOf(knowing({}), TEST_1, TODAY)).toBe(TEST_2);
    expect(noticeOf(knowing({}), TEST_2, TODAY)).toBeNull();
    expect(noticeOf(knowing({}), TEST_3, TODAY)).toBeNull();
    expect(noticeOf(NEW_STATE, TEST_1, TODAY)).toBeNull();
  });

  it('after a notice, the same version is quiet for seven days, and a newer one is told at once', () => {
    const told = toldOf(knowing({}), TEST_2, new Date(2026, 11, 27, 23, 59));

    expect(told).toEqual(knowing({ told: TEST_2, quietUntil: '2027-01-03' }));
    expect(['2026-12-27', '2027-01-02', '2027-01-03', '2027-01-04'].map((day) => noticeOf(told, TEST_1, day))).toEqual([null, null, TEST_2, TEST_2]);
    expect(noticeOf({ ...told, newest: TEST_3 }, TEST_1, TODAY)).toBe(TEST_3);
    // A day that a wrong clock wrote does not keep the version quiet for years.
    expect(noticeOf({ ...told, quietUntil: '2027-01-04' }, TEST_1, TODAY)).toBe(TEST_2);
    expect(noticeOf({ ...told, quietUntil: '2099-01-01' }, TEST_1, TODAY)).toBe(TEST_2);
    expect(noticeOf({ ...told, quietUntil: null }, TEST_1, TODAY)).toBe(TEST_2);
  });

  it('"not this version" holds for that version only, and "stop" for all, but both can still be asked for', () => {
    expect(noticeOf(knowing({ skipped: TEST_2 }), TEST_1, TODAY)).toBeNull();
    expect(noticeOf(knowing({ skipped: TEST_2, newest: TEST_3 }), TEST_1, TODAY)).toBe(TEST_3);
    expect(noticeOf(knowing({ checks: 'off' }), TEST_1, TODAY)).toBeNull();
    expect(newerThan(TEST_1, knowing({ checks: 'off', skipped: TEST_2 }))).toBe(TEST_2);
  });
});

describe('when Ask Marcel looks for a new version', () => {
  it('one time a day, and never after "stop"', () => {
    expect(isCheckDue(NEW_STATE, TODAY)).toBe(true);
    expect(isCheckDue(knowing({}), TODAY)).toBe(false);
    expect(isCheckDue(knowing({}), '2026-12-28')).toBe(true);
    // A clock that was wrong does not stop the checks for years.
    expect(isCheckDue(knowing({ triedOn: '2031-01-01' }), TODAY)).toBe(true);
    expect(isCheckDue(knowing({ checks: 'off' }), '2026-12-28')).toBe(false);
  });

  it('the day is the one on the calendar of this computer', () => {
    expect([localDay(new Date(2026, 0, 5, 0, 0)), localDay(new Date(2026, 11, 27, 23, 59))]).toEqual(['2026-01-05', TODAY]);
  });
});

describe('the file with the answers of the owner', () => {
  it('gives back what was written', () => {
    const state = knowing({ told: TEST_2, quietUntil: '2027-01-03', skipped: TEST_1 });

    expect(stateOf(JSON.stringify(state))).toEqual(state);
    expect(stateOf(JSON.stringify(NEW_STATE))).toEqual(NEW_STATE);
  });

  it('a damaged file counts as "stop", and a value of the wrong form as not there', () => {
    const nothing = { ...NEW_STATE, checks: 'off' as const };

    for (const text of ['', '{', '[]', '{}', '{"checks":"maybe"}', '{"checks":true}']) expect([text, stateOf(text)]).toEqual([text, nothing]);
    expect(stateOf('{"checks":"on","checkedOn":"x2026-12-27","triedOn":7,"newest":"next","told":3,"quietUntil":"2026-12-271","skipped":"https://example.com"}')).toEqual(NEW_STATE);
  });
});
