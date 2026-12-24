import { describe, expect, it } from 'bun:test';
import type { ProcessMark } from './process-start.ts';
import { bootMark, FIRST_NAMESPACE, isOtherProcess, markIn, placeMark } from './process-start.ts';

const at = (time: string): string => `2026-12-23T${time}.000Z`;

describe('two processes with one id', () => {
  it.each([
    ['one that started after it', at('09:00:00'), at('11:30:00'), true],
    ['one that started some more than a minute after it', at('09:00:00'), at('09:01:01'), true],
    ['one that started in the minute that is allowed', at('09:00:00'), at('09:01:00'), false],
    ['one that started before it, as after a clock that was set back', at('09:00:00'), at('07:00:00'), false],
    ['the same count from the same start of the computer', bootMark('a', '100'), bootMark('a', '100'), false],
    ['another count', bootMark('a', '100'), bootMark('a', '101'), true],
    ['the same count from another start of the computer', bootMark('a', '100'), bootMark('b', '100'), true],
    ['a time against a count', at('09:00:00'), bootMark('2026-12-24', '100'), false],
    ['a count against a time', bootMark('2020-01-01', '1'), at('09:00:00'), false],
    // `Date.parse` reads the year 500 in this one.
    ['a count that a date parser reads as an early time', bootMark('a', '500'), at('09:00:00'), false],
    ['a start that is no time', at('09:00:00'), 'soon', false],
    ['a start that the system does not give', at('09:00:00'), undefined, false],
    ['a lock with no start', undefined, at('11:30:00'), false],
  ])('%s', (_, kept, now, isOther) => {
    const where = placeMark('computer', FIRST_NAMESPACE);
    const markOf = (process: string | undefined): ProcessMark | undefined => (process === undefined ? undefined : { process, where });
    expect(isOtherProcess(markOf(kept), markOf(now))).toBe(isOther);
  });

  const box = 'pid:[4026532700]';
  it.each([
    ['another container of the computer', [bootMark('a', '100'), placeMark('one', FIRST_NAMESPACE)], [bootMark('a', '101'), placeMark('one', box)], false],
    ['two containers', [bootMark('a', '100'), placeMark('one', 'pid:[4026532701]')], [bootMark('a', '101'), placeMark('one', box)], false],
    ['another computer, with a time', [at('09:00:00'), placeMark('one')], [at('11:30:00'), placeMark('two')], false],
    ['another computer, with a count', [bootMark('a', '100'), placeMark('one', FIRST_NAMESPACE)], [bootMark('b', '100'), placeMark('two', FIRST_NAMESPACE)], false],
    // The number of a namespace is given again too, and a container knows only its own processes.
    ['the same container', [bootMark('a', '100'), placeMark('one', box)], [bootMark('a', '101'), placeMark('one', box)], true],
    ['a container after a restart of the computer', [bootMark('a', '100'), placeMark('one', box)], [bootMark('b', '100'), placeMark('one', box)], false],
  ] as const)('%s', (_, [kept, there], [now, here], isOther) => {
    expect(isOtherProcess({ process: kept, where: there }, { process: now, where: here })).toBe(isOther);
  });
});

describe('the mark in a lock', () => {
  it('counts only when it is whole', () => {
    expect(markIn({ process: 'a', where: 'b', pid: 7 })).toEqual({ process: 'a', where: 'b' });
    for (const fields of [{}, { process: 'a' }, { where: 'b' }, { process: 5, where: 'b' }, { process: 'a', where: 5 }]) expect(markIn(fields)).toBeUndefined();
  });
});
