import { failedRowsIn, givenUpKeysIn } from './failed-source.ts';
import { NOT_KEPT, shownNameOf } from './failed-part.ts';
import { jsonFieldsOf } from './utilities/json-fields.ts';

// A note of the copy that the disk refuses to take, by its row in a problem file of ask-marcel-office-sync. The update passes over it and
// ends well. It tries again in the next two runs, and then gives the note up: from there on it tries one time a day.
export type StuckNote = { readonly key: string; readonly name: string; readonly message: string; readonly isGivenUp: boolean };

const VERSION = 1;
const WRITE_FAILED = /(?:^|: )write-failed: /;
// The sync tool gives that word for a task, a chat, a post or a file. For a mail, a meeting, a card, a page or a list the row starts with
// the code of the disk. These say that the disk did not take the note. A code of the network, for example ECONNRESET, is not here.
const DISK_CODES: ReadonlySet<string> = new Set(
  // Windows gives ENOENT for a drive that is gone and for a path that is too long, and UNKNOWN for a fault that has no code.
  ['EPERM', 'EACCES', 'EBUSY', 'ENOSPC', 'EDQUOT', 'EROFS', 'EIO', 'EMFILE', 'ENFILE', 'EISDIR', 'ENOTDIR', 'ENAMETOOLONG', 'ENOENT', 'UNKNOWN']
);
// Behind the text of the code stands the call that failed. A converter that did not start has another call and is no fault of a note.
const CODE_AND_CALL = /^([A-Z]+): [^,']*, ([a-z]+)\b/;
const FILE_CALLS: ReadonlySet<string> = new Set([
  'open',
  'read',
  'stat',
  'write',
  'rename',
  'mkdir',
  'copyfile',
  'unlink',
  'ftruncate',
  'truncate',
  'fsync',
  'fdatasync',
  'link',
  'close',
  'scandir',
]);
// The sync tool makes these pages again from the notes: nothing is missing in the copy without them.
const PAGES: ReadonlySet<string> = new Set(['_index.md', '_board.md', '_sync-report.md']);
const PEOPLE_PAGE = '_meta/people.jsonl';
const NO_SPACE = /\b(?:ENOSPC|EDQUOT)\b/;
// The sync tool adds the length to a path that is too long. The code is then the one of a file that a program holds.
const IS_HELD = /\b(?:EBUSY|EPERM|EACCES)\b(?!.*\(the path has )/;
const NAMES = 3;

const fileOf = (item: string): string => item.slice(item.lastIndexOf('/') + 1);

// The item of a file is its path, and the item of a post is `<channel>/<title>`. A page has `<group>/<section>/<title>`, with or without
// the group, so nobody can say where its title starts. A title can have a slash of its own.
const nameOf = (kind: unknown, item: string): string => {
  if (kind === 'site') return fileOf(item);
  if (kind === 'team') return item.slice(item.indexOf('/') + 1);
  return kind === 'mailbox' || kind === 'group' ? item.replace(/^thread /, '') : item;
};

const isByTheDisk = (message: string): boolean => {
  const cause = message.startsWith(NOT_KEPT) ? message.slice(NOT_KEPT.length) : message;
  const [, code = '', call = ''] = CODE_AND_CALL.exec(cause) ?? [];
  return WRITE_FAILED.test(message) || (FILE_CALLS.has(call) && DISK_CODES.has(code));
};

// The plan has a line of its own for a whole source, or a whole part of it.
const isStuck = (line: string, item: string, message: string): boolean =>
  isByTheDisk(message) && !PAGES.has(fileOf(item)) && item !== PEOPLE_PAGE && failedRowsIn(line).length + givenUpKeysIn(line).length === 0;

const isTried = (list: unknown): boolean => list === 'failed' || list === 'given-up';

export const stuckNotesIn = (problems: string): ReadonlyArray<StuckNote> =>
  problems.split('\n').flatMap((line) => {
    const { version, source_kind: kind, source, list, place, day, item, message } = jsonFieldsOf(line);
    if (version !== VERSION || typeof item !== 'string' || typeof message !== 'string' || !isTried(list) || !isStuck(line, item, message)) return [];
    return { key: JSON.stringify([kind, source, place, day, item]), name: nameOf(kind, item), message, isGivenUp: list === 'given-up' };
  });

const reasonOf = (notes: ReadonlyArray<StuckNote>): string => {
  if (notes.some(({ message }) => NO_SPACE.test(message))) return 'your disk is full. Make some space. Ask Marcel tries again by itself.';
  if (notes.every(({ message }) => IS_HELD.test(message)))
    return 'another program holds them, or you have no right to write there. Close the programs that use your copy. Ask Marcel tries again by itself.';
  return 'Ask Marcel could not write to your disk. If this line stays for some days, ask for help.';
};

// `notes`: the ones that failed in more than one run.
export const stuckNotesLines = (notes: ReadonlyArray<StuckNote>): ReadonlyArray<string> => {
  if (notes.length === 0) return [];
  const names = notes.slice(0, NAMES).map(({ name }) => shownNameOf({ kind: '', source: name }));
  const more = notes.length > NAMES ? ` and ${notes.length - NAMES} more` : '';
  const count = notes.length === 1 ? '1 note' : `${notes.length} notes`;
  return [`- **Not written to your copy: ${count}** (${names.join(', ')}${more}). Ask Marcel tried in more than one run. Reason: ${reasonOf(notes)}`];
};
