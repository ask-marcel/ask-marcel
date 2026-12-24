import { describe, expect, it } from 'bun:test';
import { readProblemFile } from './problem-file.ts';

const PATH = '_runs/2026-12-23T08-00-00.000Z/problems.jsonl';
const row = (item: string): string =>
  JSON.stringify({ version: 1, source_kind: 'mailbox', source: 'Mailbox', list: 'no-access', item, place: 'Offer', day: '2026-12-23', message_id: null, url: null });
const read = (text: string): readonly [ReadonlyArray<string>, number] => {
  const { files, unread } = readProblemFile(PATH, text);
  return [files.map(({ file }) => file), unread.length];
};

describe('the last line of a problem file', () => {
  it('of an update that was killed can be cut: it is no line that the owner must hear of', () => {
    expect(read(`${row('a.pdf')}\n${row('b.pdf').slice(0, 40)}`)).toEqual([['a.pdf'], 0]);
  });

  it('counts when it is whole, with and without a line break', () => {
    expect(read(`${row('a.pdf')}\n${row('b.pdf')}`)).toEqual([['a.pdf', 'b.pdf'], 0]);
    expect(read(`${row('a.pdf')}\n${row('b.pdf')}\n`)).toEqual([['a.pdf', 'b.pdf'], 0]);
  });

  it('that is no start of a row is told', () => {
    expect(read(`${row('a.pdf')}\nbad`)).toEqual([['a.pdf'], 1]);
  });

  it('that is broken and has a line break is told, as each broken line above it', () => {
    expect(read(`{"cut\n${row('a.pdf')}\n{"cut\n`)).toEqual([['a.pdf'], 2]);
  });
});
