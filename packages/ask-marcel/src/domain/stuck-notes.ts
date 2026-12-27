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
  // Windows gives ENOENT for a drive that is gone and for a path that is too long.
  ['EPERM', 'EACCES', 'EBUSY', 'ENOSPC', 'EDQUOT', 'EROFS', 'EIO', 'EMFILE', 'ENFILE', 'EISDIR', 'ENOTDIR', 'ENAMETOOLONG', 'ENOENT']
);
const CODE = /^([A-Z]+): /;
// Windows gives this for a fault that has no code.
const NO_CODE = 'UNKNOWN: unknown error';
// The sync tool makes these pages again from the notes: nothing is missing in the copy without them.
const PAGES: ReadonlySet<string> = new Set(['_index.md', '_board.md', '_sync-report.md', 'people.jsonl']);
const NO_SPACE = /\b(?:ENOSPC|EDQUOT)\b/;
// The sync tool adds the length to a path that is too long. The code is then the one of a file that a program holds.
const IS_HELD = /\b(?:EBUSY|EPERM|EACCES)\b(?!.*\(the path has )/;
const NAMES = 3;

const fileOf = (item: string): string => item.slice(item.lastIndexOf('/') + 1);

// The items of these kinds are a path. Each other one is a subject or a title, and it can have a slash of its own.
const HAS_PATHS: ReadonlySet<unknown> = new Set(['site', 'team', 'notebook']);
const OF_MAIL: ReadonlySet<unknown> = new Set(['mailbox', 'group']);
const nameOf = (kind: unknown, item: string): string => {
  if (HAS_PATHS.has(kind)) return fileOf(item);
  return OF_MAIL.has(kind) ? item.replace(/^thread /, '') : item;
};

const isByTheDisk = (message: string): boolean => {
  const cause = message.startsWith(NOT_KEPT) ? message.slice(NOT_KEPT.length) : message;
  return WRITE_FAILED.test(message) || cause.startsWith(NO_CODE) || DISK_CODES.has(CODE.exec(cause)?.[1] ?? '');
};

// The plan has a line of its own for a whole source, or a whole part of it.
const isStuck = (line: string, item: string, message: string): boolean =>
  isByTheDisk(message) && !PAGES.has(fileOf(item)) && failedRowsIn(line).length + givenUpKeysIn(line).length === 0;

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
