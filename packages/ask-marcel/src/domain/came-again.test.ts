import { describe, expect, it } from 'bun:test';
import { idsOf, isToldBefore, keptNoteOf } from './came-again.ts';

const noteOf = (...lines: ReadonlyArray<string>): string => ['---', ...lines, '---', '', 'Hello.'].join('\n');

describe('the ids of a note', () => {
  it('are the values of the lines that are an id as a whole', () => {
    const note = noteOf('team_id: t1', 'post_id: "p1"', 'about: see_id: x1', 'other_id: "a"b"', 'team: Sales');

    expect([...idsOf(note)]).toEqual(['t1', 'p1']);
  });

  it('are none in a note with no such line', () => {
    expect(idsOf(noteOf('team: Sales')).size).toBe(0);
  });
});

describe('an item that came a second time', () => {
  const at = '2026-12-01T08:00:00.000Z';
  const note = noteOf('post_id: "p1"', `last_modified: "${at}"`);
  const isTold = (lastStart: number): boolean => isToldBefore([{ run: at, kind: 'added', key: 'p1', when: at }], note, [keptNoteOf(note)], lastStart);

  it('was told when it is older than the start of the last collect, and is news from that moment on', () => {
    expect([isTold(Date.parse(at) + 1), isTold(Date.parse(at))]).toEqual([true, false]);
  });
});
