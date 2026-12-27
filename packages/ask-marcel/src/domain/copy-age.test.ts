import { describe, expect, it } from 'bun:test';
import { copyAgeLines, copyAgeOf } from './copy-age.ts';

const AT = '2026-12-07T09:05:00.000Z';
const REST = '2026-12-07T08:30:00.000Z';
const textOf = (fields: object): string => JSON.stringify({ ok: true, startedAt: AT, restAsOf: REST, ...fields });

describe('the age of the copy in the head of the plan', () => {
  it('tells both times after a collect that asked for mail, calendar, chats and tasks alone', () => {
    const age = copyAgeOf(textOf({}));

    expect(age).toEqual({ at: AT, restAsOf: REST });
    expect(copyAgeLines(age, 'Europe/Paris')).toEqual(['- Data as of: 10:05 for mail, calendar, chats and tasks. All the rest: 09:30']);
  });

  it('names the day of the rest when that is another day in the zone of the owner', () => {
    const age = { at: '2026-12-06T23:30:00.000Z', restAsOf: '2026-12-06T22:30:00.000Z' };

    expect(copyAgeLines(age, 'Europe/Paris')).toEqual(['- Data as of: 00:30 for mail, calendar, chats and tasks. All the rest: 2026-12-06 23:30']);
    expect(copyAgeLines(age, 'UTC')).toEqual(['- Data as of: 23:30 for mail, calendar, chats and tasks. All the rest: 22:30']);
  });

  it('says nothing after a complete update, after a collect that failed, or with a time that is none', () => {
    for (const fields of [{ restAsOf: undefined }, { ok: false }, { restAsOf: 'soon' }, { startedAt: 'soon' }]) expect(copyAgeOf(textOf(fields))).toBeNull();
    expect(copyAgeOf('{')).toBeNull();
    expect(copyAgeLines(null, 'UTC')).toEqual([]);
    expect(copyAgeLines(undefined, 'UTC')).toEqual([]);
  });
});
