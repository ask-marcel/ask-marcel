import { describe, expect, it } from 'bun:test';
import { isFileNote, meetingOf, settledAt } from './older-files.ts';

describe('the note of a file', () => {
  it('is each note in a library, in a OneDrive and in a Loop workspace, and none of a day or a post', () => {
    const paths = ['SharePoint sites/Offers/a.md', 'OneDrive/a.md', 'Loop workspaces/Garden/a.md', 'Chats/Sam/2026-11-20.md', 'Teams/Garden/General/seeds.md'];

    expect(paths.map((path) => isFileNote(path))).toEqual([true, true, true, false, false]);
  });

  it('names the note of its meeting only when a meeting carried it', () => {
    expect(meetingOf('Calendar/2026-12-09/Review.attachments/Seats.csv.md')).toBe('Calendar/2026-12-09/Review.md');
    expect(meetingOf('OneDrive/Seats.csv.md')).toBeUndefined();
  });

  it('of a linked file is settled when the file changed at the moment of the message with the link', () => {
    const at = '2026-11-20T09:00:00Z';
    const note = ['---', `in_message: "${at}"`, `last_modified: "${at}"`, '---', ''].join('\n');

    expect(settledAt('Chats/Sam/2026-11-20/_linked/Plan.docx.md', note, '')).toBe(Date.parse(at));
  });
});
