import { describe, expect, it } from 'bun:test';
import { noteIdsOf } from './write-log.ts';

const note = (...lines: ReadonlyArray<string>): string => ['---', ...lines, '---', '', 'task_id: in-the-text'].join('\n');

describe('the Graph id in the front matter of a store note', () => {
  it('is the value of task_id or event_id, with no quotes around it', () => {
    expect(noteIdsOf(note('title: Call', 'task_id: "0-task=="'))).toEqual(['0-task==']);
    expect(noteIdsOf(note('event_id: AAMkEvent=').replaceAll('\n', '\r\n'))).toEqual(['AAMkEvent=']);
    expect(noteIdsOf(note('task_id: a "b"', 'event_id: "a" b'))).toEqual(['a "b"', '"a" b']);
  });

  it('is not taken from another field, from a text with no front matter, or from a front matter with no end', () => {
    expect(noteIdsOf(note('old_task_id: a', 'my task_id: b', 'task_id:c'))).toEqual([]);
    expect(noteIdsOf('Title\ntask_id: a\n---\n')).toEqual([]);
    expect(noteIdsOf('---\ntask_id: a\n')).toEqual([]);
  });
});
