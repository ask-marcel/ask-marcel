import { describe, expect, it } from 'bun:test';
import { failedRowsIn } from './failed-source.ts';

const ROW = { version: 1, source_kind: 'chats', source: 'Chats', list: 'failed', item: 'Chats', message: 'failed at listChats: transient: timeout' };
const FOUND = { kind: 'chats', source: 'Chats', reason: 'transient: timeout' };

describe('the sources of a problem file that failed as a whole', () => {
  it('have their name, their kind and the reason with no step', () => {
    const garden = { ...ROW, source_kind: 'site', source: 'Garden', item: 'Garden', message: 'failed at sync: no library chosen for Garden' };

    expect(failedRowsIn(`${JSON.stringify(ROW)}\r\n${JSON.stringify(garden)}\n`)).toEqual([FOUND, { kind: 'site', source: 'Garden', reason: 'no library chosen for Garden' }]);
  });

  it('give their reason in one line', () => {
    expect(failedRowsIn(JSON.stringify({ ...ROW, message: 'failed at listChats: throttled:\n too  many calls ' }))).toEqual([{ ...FOUND, reason: 'throttled: too many calls' }]);
  });

  it.each([
    ['one item that failed', { item: 'Budget.xlsx' }],
    ['an item with the name of its source', { message: 'transient: timeout' }],
    ['an item that names a step later in its cause', { message: 'transient: failed at listChats: timeout' }],
    ['a refused place', { list: 'no-access' }],
    ['a row of another version', { version: 2 }],
    ['a row with no kind of source', { source_kind: null }],
    ['a row with no name', { source: null, item: null }],
    ['a row with no cause', { message: null }],
  ])('do not come from %s', (_, more) => {
    expect(failedRowsIn(`${JSON.stringify({ ...ROW, ...more })}\n{"cut`)).toEqual([]);
  });
});
