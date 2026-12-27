import { dayBefore } from '../domain/calendar-day.ts';
import type { DirectoryAnswer, DirectoryPerson } from '../domain/directory-answer.ts';
import { MANAGER_ARGUMENTS, OWNER_ARGUMENTS, personArguments, readDirectoryAnswer, REPORTS_ARGUMENTS } from '../domain/directory-answer.ts';
import type { Lookup, LookupBook } from '../domain/lookup-book.ts';
import { againTomorrow, dueLookups, isOwnerDue, NO_LOOKUPS, parseLookups, renderLookups, roomOn } from '../domain/lookup-book.ts';
import type { Result } from '../domain/result.ts';
import { err, ok } from '../domain/result.ts';
import type { KeptRow } from '../domain/row-book.ts';
import type { Clock } from './ports/clock.ts';
import type { Files } from './ports/files.ts';
import type { Processes } from './ports/processes.ts';
import type { StepError } from './ports/step-error.ts';

export type LookupDeps = { readonly files: Files; readonly clock: Clock; readonly processes: Processes; readonly home: string; readonly workspace: string };

// `found`: the facts of each row. `reason`: why it stopped early.
export type Looked = {
  readonly found: ReadonlyMap<number, DirectoryPerson>;
  readonly count: number;
  readonly reason: string | null;
  readonly book: LookupBook;
};

const LOOKUP_LIMIT_MS = 15_000;
// All the look-ups of one run together, so that the command ends in less than 2 minutes. The next run goes on.
const RUN_LIMIT_MS = 50_000;
const MAX_FAILURES = 3;
// With no sign-in, no other look-up works.
const NO_SIGN_IN = 'not_authenticated';

const lookupsPath = (home: string): string => `${home}/people-lookups.json`;

export const readLookups = async ({ files, home }: LookupDeps): Promise<LookupBook> => {
  const text = await files.readText(lookupsPath(home));
  return text.ok ? parseLookups(text.value) : NO_LOOKUPS;
};
export const writeLookups = async ({ files, home }: LookupDeps, book: LookupBook): Promise<Result<true, StepError>> => {
  const written = await files.writeText(lookupsPath(home), renderLookups(book));
  return written.ok ? ok(true) : err({ step: 'people', cause: written.error.kind, message: written.error.message });
};

const ask = async ({ processes, workspace }: LookupDeps, args: ReadonlyArray<string>): Promise<DirectoryAnswer> => {
  const run = await processes.run(['ask-marcel-office-read', ...args], { cwd: workspace, timeoutMs: LOOKUP_LIMIT_MS, wholeStdout: true });
  return run.ok ? readDirectoryAnswer(run.value.output) : { kind: 'failed', code: '', message: run.error.message };
};

const counted = (book: LookupBook, today: string, calls: number): LookupBook => ({ ...book, day: today, count: (book.day === today ? book.count : 0) + calls });

type OwnerLooked = { readonly book: LookupBook; readonly reason: string | null };

const OWNER_CALLS = [OWNER_ARGUMENTS, MANAGER_ARGUMENTS, REPORTS_ARGUMENTS];
const peopleOf = (answer: DirectoryAnswer | undefined): ReadonlyArray<DirectoryPerson> => (answer?.kind === 'people' ? answer.people : []);

// The owner, their manager and their reports, one time a week. After a failure the facts of before stay, and it asks again
// tomorrow. Only with no sign-in the other look-ups stop too.
export const lookUpOwner = async (deps: LookupDeps, book: LookupBook): Promise<OwnerLooked> => {
  const now = deps.clock.now();
  if (!isOwnerDue(book, now) || roomOn(book, now) < OWNER_CALLS.length) return { book, reason: null };
  const today = dayBefore(now, 0);
  const answers: DirectoryAnswer[] = [];
  for (const args of OWNER_CALLS) {
    const answer = await ask(deps, args);
    answers.push(answer);
    if (answer.kind === 'failed' && answer.code === NO_SIGN_IN) return { book: counted(book, today, answers.length), reason: answer.message };
  }
  const [owner, ...close] = answers;
  const isWhole = answers.every(({ kind }) => kind !== 'failed');
  const facts = {
    ownerDay: isWhole ? today : againTomorrow(now),
    owner: peopleOf(owner)[0]?.id ?? book.owner,
    close: close.some(({ kind }) => kind === 'failed') ? book.close : close.flatMap((answer) => peopleOf(answer).map(({ address }) => address)).filter((address) => address !== ''),
  };
  return { book: { ...counted(book, today, answers.length), ...facts }, reason: null };
};

type Progress = { readonly looked: Looked; readonly failures: number };

// What to remember of one look-up that had an answer.
const seen = (book: LookupBook, { nr, address }: Lookup, person: DirectoryPerson | undefined, today: string): LookupBook => {
  const after = { ...book, looked: { ...book.looked, [nr]: today } };
  if (person === undefined) return { ...after, nobody: { ...book.nobody, [address]: today } };
  return person.id === book.owner ? { ...after, mine: [...new Set([...book.mine, address])] } : after;
};

const after = ({ looked, failures }: Progress, { nr, address }: Lookup, answer: DirectoryAnswer, now: Date): Progress => {
  const count = looked.count + 1;
  if (answer.kind === 'failed') {
    const isEnd = answer.code === NO_SIGN_IN || failures + 1 === MAX_FAILURES;
    // Tomorrow again, but behind the new persons: one address that always fails stops nobody.
    const book = { ...looked.book, looked: { ...looked.book.looked, [nr]: againTomorrow(now) } };
    return { looked: { ...looked, book, count, reason: isEnd ? answer.message : null }, failures: failures + 1 };
  }
  const [person] = peopleOf(answer);
  const book = seen(looked.book, { nr, address }, person, dayBefore(now, 0));
  const found = peopleOf(answer)
    .slice(0, 1)
    .filter(({ id }) => id !== book.owner);
  return { looked: { ...looked, count, book, found: new Map([...looked.found, ...found.map((one) => [nr, one] as const)]) }, failures: 0 };
};

// The look-ups of today, one after the other. Three failures in a row, no sign-in or the time limit stop them.
export const lookUp = async (deps: LookupDeps, rows: ReadonlyArray<KeptRow>, companies: ReadonlySet<string>, start: LookupBook): Promise<Looked> => {
  const now = deps.clock.now();
  const today = dayBefore(now, 0);
  let progress: Progress = { looked: { found: new Map(), count: 0, reason: null, book: start }, failures: 0 };
  const due = dueLookups(rows, companies, start, now).slice(0, roomOn(start, now));
  for (const one of due) {
    if (deps.clock.now().getTime() - now.getTime() > RUN_LIMIT_MS)
      return { ...progress.looked, reason: 'the time for the look-ups of this run is over', book: counted(progress.looked.book, today, progress.looked.count) };
    progress = after(progress, one, await ask(deps, personArguments(one.address)), now);
    if (progress.looked.reason !== null) break;
  }
  const { looked } = progress;
  return { ...looked, book: counted(looked.book, today, looked.count) };
};
