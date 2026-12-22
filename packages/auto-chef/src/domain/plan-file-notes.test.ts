import { describe, expect, it } from 'bun:test';
import { planPartsOf } from './plan-file.ts';

const notesOf = (...lines: ReadonlyArray<string>): string | null => planPartsOf(lines.join('\n'), '2026-12-22').notes;

describe('the notes of the owner when the exact heading is not there', () => {
  it('the last heading with the full name counts, at any level, and also after a code block that is not closed', () => {
    expect(notesOf('## Trip', '', '### your notes', '', 'Call Ann.')).toBe('Call Ann.');
    expect(notesOf('## Trip', '```', 'npm run x', '', '## Your notes:', '', 'Call Ann.')).toBe('Call Ann.');
    expect(notesOf('# Your notes', '', 'Of the trip.', '', '##### YOUR NOTES', '', 'Call Ann.')).toBe('Call Ann.');
    expect(notesOf('## Notes', '', 'Of the run.', '', '### Your notes', '', 'Call Ann.', '', '## Notes', 'x')).toBe('Call Ann.\n\n## Notes\nx');
  });

  it('a short name counts only at level 1 or 2 and outside a code block', () => {
    expect(notesOf('### My notes', '', 'x')).toBeNull();
    expect(notesOf('```', '## My notes', '```')).toBeNull();
    expect(notesOf('# Notes', '', 'Call Ann.', '', '### Notes', '', 'x')).toBe('Call Ann.\n\n### Notes\n\nx');
  });
});
