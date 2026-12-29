import { expect, it } from 'bun:test';
import { movesToWords, newStartsOf } from './moved-draft.ts';
import type { AskedWrite } from './write-ops.ts';

const START = '2027-01-13T16:00';
const writeOf = (command: string, options: AskedWrite['options']): AskedWrite => ({ kind: 'calendar', command, options, op: null, title: 'Call', why: 'The call moved' });

it('only a changed calendar draft has a new start, and a missing field is an empty one', () => {
  const starts = newStartsOf([
    writeOf('update-calendar-draft', { 'event-id': 'ev-1', start: START }),
    writeOf('update-calendar-draft', { 'event-id': 'ev-2' }),
    writeOf('update-calendar-draft', { start: START }),
    writeOf('delete-calendar-draft', { 'event-id': 'ev-3', start: START }),
  ]);

  expect([...starts]).toEqual([
    ['ev-1', START],
    ['ev-2', ''],
    ['', START],
  ]);
});

it('a day inside other words is no new start', () => {
  expect(movesToWords('2027-01-12T07:30:00Z', START, 'Asia/Shanghai')).not.toBe('');
  expect(movesToWords('2027-01-12T07:30:00Z', `from ${START}`, 'Asia/Shanghai')).toBe('');
});
