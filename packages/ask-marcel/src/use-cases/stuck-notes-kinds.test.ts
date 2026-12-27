import { describe, expect, it } from 'bun:test';
import { failedRowsIn } from '../domain/failed-source.ts';
import { stuckNotesLines } from '../domain/stuck-notes.ts';
import { createFilesFake } from '../test-helpers/files-fake.ts';
import { stuckNotes } from './stuck-notes.ts';

// How ask-marcel-office-sync writes a note that the disk refused differs with the kind of the source. The messages with EPERM are the
// ones that the real program wrote for notes with a read-only flag. Only the paths are shorter.
const [STORE, AT, STAMP] = ['store', '2026-12-09T08:00:00.123Z', '2026-12-09T08-00-00.123Z'];
const rowOf = (kind: string, item: string, message: string): string =>
  JSON.stringify({ version: 1, source_kind: kind, source: 'Fabrikam', list: 'given-up', place: null, day: null, item, message });

const linesOf = async (kind: string, item: string, message: string): Promise<ReadonlyArray<string>> => {
  const problems = `${rowOf(kind, item, message)}\n`;
  const texts = { [`${STORE}/.last-update.json`]: JSON.stringify({ at: AT, last_run: AT }), [`${STORE}/_runs/${STAMP}/problems.jsonl`]: problems };
  return stuckNotesLines(await stuckNotes(createFilesFake({ texts }), STORE));
};

const noRight = (path: string): string => `EPERM: operation not permitted, rename '${path}.~040571' -> '${path}'`;
const NOT_ASIDE = 'its earlier version would not move to _archive/: write-failed: EPERM. The file is open in another program, or you have no right to write there: close it';

const lineOf = (name: string, reason: string): ReadonlyArray<string> => [
  `- **Not written to your copy: 1 note** (${name}). Ask Marcel tried in more than one run. Reason: ${reason}`,
];
const CLOSE = 'another program holds them, or you have no right to write there. Close the programs that use your copy. Ask Marcel tries again by itself.';
const NO_SPACE = 'your disk is full. Make some space. Ask Marcel tries again by itself.';
const HELP = 'Ask Marcel could not write to your disk. If this line stays for some days, ask for help.';

describe('a note that the disk refused', () => {
  it.each([
    ['mailbox', 'thread Topic c4', noRight('Mailbox/threads/topic-c4/topic-c4.md'), 'Topic c4'],
    ['group', 'thread Group one', noRight('Group inboxes/Sales Box/threads/group-one/group-one.md'), 'Group one'],
    ['calendar', 'Meeting e3', noRight('Calendar/2026-12-24/Meeting e3.md'), 'Meeting e3'],
    ['plan', 'Card k1', noRight('Planner/Launch/Doing/Card k1.md'), 'Card k1'],
    ['notebook', 'Days/Page pg1', noRight('OneNote/Diary/Days/Page pg1.md'), 'Days/Page pg1'],
    ['lists', 'Risks', noRight('SharePoint lists/Projects/Risks.md'), 'Risks'],
    ['chats', 'Sam Poe/2026-12-23', NOT_ASIDE, 'Sam Poe/2026-12-23'],
    ['team', 'General/Post p2', NOT_ASIDE, 'Post p2'],
    ['site', 'Documents/Budget.csv', NOT_ASIDE, 'Budget.csv'],
    ['todo', 'Task t3', NOT_ASIDE, 'Task t3'],
  ])('is told for the kind %s', async (kind, item, message, name) => {
    expect(await linesOf(kind, item, message)).toEqual(lineOf(name, CLOSE));
  });

  it('keeps its whole subject when that has a slash', async () => {
    expect(await linesOf('mailbox', 'thread Offer 3/4', noRight('a.md'))).toEqual(lineOf('Offer 3/4', CLOSE));
    expect(await linesOf('mailbox', 'Thanks for the thread Offer', noRight('a.md'))).toEqual(lineOf('Thanks for the thread Offer', CLOSE));
    expect(await linesOf('notebook', 'Year/Days/Offer 3/4', noRight('a.md'))).toEqual(lineOf('Year/Days/Offer 3/4', CLOSE));
    expect(await linesOf('team', 'General/Offer 3/4', NOT_ASIDE)).toEqual(lineOf('Offer 3/4', CLOSE));
    expect(await linesOf('todo', 'thread a/b', noRight('a.md'))).toEqual(lineOf('thread a/b', CLOSE));
  });

  it.each([
    ["EBUSY: resource busy or locked, open 'C:/Marcel/a.md'", CLOSE],
    ["EACCES: permission denied, open 'C:/Marcel/a.md'", CLOSE],
    ['ENOSPC: no space left on device, write', NO_SPACE],
    ['EDQUOT: disk quota exceeded, write', NO_SPACE],
    ['EIO: i/o error, write', HELP],
    ['EROFS: read-only file system, open', HELP],
    ['ENAMETOOLONG: name too long, open', HELP],
    ['EISDIR: illegal operation on a directory, rename', HELP],
    ['ENOTDIR: not a directory, open', HELP],
    ['EMFILE: too many open files, open', HELP],
    ['ENFILE: file table overflow, open', HELP],
    ['UNKNOWN: unknown error, open', HELP],
    // Windows says this of a drive that is gone and of a path that is too long.
    ["ENOENT: no such file or directory, open 'C:/Marcel/a.md'", HELP],
    ["EPERM: operation not permitted, open 'C:/Marcel/a.md' (the path has 270 characters, and Windows accepts at most 259)", HELP],
  ])('says what the owner can do: %s', async (message, reason) => {
    expect(await linesOf('mailbox', 'thread Topic c4', message)).toEqual(lineOf('Topic c4', reason));
  });

  it.each(['ECONNRESET: socket closed', 'ETIMEDOUT: timed out', 'ENOTFOUND: graph.microsoft.com', 'UNKNOWN: no reason', 'the mail EPERM: is gone', 'EPERMX: no', 'no code'])(
    'is no such note when the message is of something else: %s',
    async (message) => {
      expect(await linesOf('mailbox', 'thread Topic c4', message)).toEqual([]);
    }
  );

  it.each(['open', 'read', 'stat', 'write', 'rename', 'mkdir', 'copyfile', 'unlink', 'ftruncate', 'truncate', 'fsync', 'fdatasync', 'link', 'close', 'scandir'])(
    'is told when the call %s failed',
    async (call) => {
      expect(await linesOf('lists', 'Risks', `EIO: i/o error, ${call}`)).toEqual(lineOf('Risks', HELP));
    }
  );

  it.each([
    "ENOENT: no such file or directory, posix_spawn '/opt/marcel/converter'",
    "EACCES: permission denied, posix_spawn '/opt/marcel/converter'",
    "EPERM: operation not permitted, uv_spawn 'C:/Marcel/converter.exe'",
    'EACCES: permission denied, spawn',
    'UNKNOWN: unknown error, spawn',
    'EACCES: permission denied',
  ])('is no such note when the converter did not start: %s', async (message) => {
    expect(await linesOf('calendar', 'Meeting e3/Offer.docx', message)).toEqual([]);
  });

  it('is told when only its path has the word of a start', async () => {
    expect(await linesOf('mailbox', 'thread Topic c4', noRight('Mailbox/a, spawn/a.md'))).toEqual(lineOf('Topic c4', CLOSE));
  });

  it('can be the file of a meeting, and then no plan says that the calendar is not updated', async () => {
    const [item, message] = ['Meeting e3/Agenda.docx', `the file could not be kept: ${noRight('Calendar/Agenda.docx')}`];

    expect(await linesOf('calendar', item, message)).toEqual(lineOf(item, CLOSE));
    expect(failedRowsIn(rowOf('calendar', item, message).replace('given-up', 'failed'))).toEqual([]);
  });

  it('has no line when it is the list of the people, which the sync tool makes again', async () => {
    expect(await linesOf('chats', '_meta/people.jsonl', noRight('Chats/_meta/people.jsonl'))).toEqual([]);
    expect(await linesOf('site', 'Documents/people.jsonl', NOT_ASIDE)).toEqual(lineOf('people.jsonl', CLOSE));
  });
});
