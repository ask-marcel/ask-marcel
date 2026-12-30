import { areAllFailing, wholeRows } from './failed-part.ts';
import { failedRowsIn } from './failed-source.ts';
import type { SyncedSource } from './synced-source.ts';
import { jsonFieldsOf } from './utilities/json-fields.ts';

// The sources that a plan asks for again when the rest of the copy is fresh: mail, calendar, chats and tasks. The kinds of
// ask-marcel-office-sync (`--only`).
const SMALL_KINDS: ReadonlyArray<string> = ['mailbox', 'calendar', 'chats', 'todo'];
export const SMALL_FLAGS: ReadonlyArray<string> = ['--only', SMALL_KINDS.join(',')];

// A complete update comes every two hours in the background. With half an hour more, a late one still counts.
const FRESH_MS = 9_000_000;

// `at`: the start of the last complete update. A time in the future is of another clock, and says nothing.
export const isFresh = (at: string, now: Date): boolean => {
  const age = now.getTime() - Date.parse(at);
  return age >= 0 && age <= FRESH_MS;
};

const VERSION = 1;
const TRIED: ReadonlySet<unknown> = new Set(['failed', 'given-up']);

// The items that a run tried and did not get, by their rows in its problem file. A line that is no row of version 1 has
// itself as its key: nobody knows what it says, so it is never one that was there before.
const triedIn = (problems: string): ReadonlyArray<string> =>
  problems.split('\n').flatMap((line) => {
    if (line.trim() === '') return [];
    const { version, source_kind: kind, source, list, place, day, item } = jsonFieldsOf(line);
    if (version !== VERSION) return `unread: ${line}`;
    return TRIED.has(list) ? JSON.stringify([kind, source, place, day, item]) : [];
  });

// Does one of these sources, or a whole part of it, fail since the last complete update? Only a complete update can say
// that it works again.
export const isSmallKindFailing = (problems: string): boolean => failedRowsIn(problems).some(({ kind }) => SMALL_KINDS.includes(kind));

// Why an update read nothing at all: the cause of the first source, when each one that it asked for fails as a whole. The sync
// tool passes over a source that fails, so it ends well also with no network. Undefined: it read something.
export const whyNothingRead = (problems: string, kept: ReadonlyArray<SyncedSource>, isSmall: boolean): string | undefined => {
  const asked = isSmall ? kept.filter(({ kind }) => SMALL_KINDS.includes(kind)) : kept;
  const rows = wholeRows(failedRowsIn(problems), kept);
  return areAllFailing(rows, asked) ? rows.map(({ reason }) => reason)[0] : undefined;
};

// ask-marcel-office-sync marks what an update had no time for: mail that waits, and the files of such mail.
const isOnlyWaiting = (problem: string): boolean => jsonFieldsOf(problem)['waits'] === true;

// Has a small fetch a problem that the last complete update did not have? The plan reads the problems of the complete update
// only, so it would not name this one. Mail that waits is no such problem: the plan names it after a small fetch too, and the next update
// goes on with it. A complete one at once would only read on in the same mail.
export const hasNewProblem = (small: string, complete: string): boolean => {
  const known = new Set(triedIn(complete));
  const problems = small
    .split('\n')
    .filter((line) => !isOnlyWaiting(line))
    .join('\n');
  return triedIn(problems).some((key) => key.startsWith('unread: ') || !known.has(key));
};
