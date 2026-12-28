import { dayBefore } from '../domain/calendar-day.ts';
import type { DirectoryAnswer, DirectoryPerson } from '../domain/directory-answer.ts';
import { MANAGER_ARGUMENTS, OWNER_ARGUMENTS, personArguments, readDirectoryAnswer, REPORTS_ARGUMENTS } from '../domain/directory-answer.ts';
import type { LookupBook } from '../domain/lookup-book.ts';
import { againTomorrow, dueLookups, failedIn, isOwnerDue, knownIn, NO_LOOKUPS, parseLookups, renderLookups, roomOn, unknownIn } from '../domain/lookup-book.ts';
import type { Result } from '../domain/result.ts';
import { err, ok } from '../domain/result.ts';
import type { KeptRow } from '../domain/row-book.ts';
import type { Cells } from '../domain/sure-table.ts';
import type { Clock } from './ports/clock.ts';
import type { Files } from './ports/files.ts';
import type { Processes } from './ports/processes.ts';
import type { StepError } from './ports/step-error.ts';

export type LookupDeps = { readonly files: Files; readonly clock: Clock; readonly processes: Processes; readonly home: string; readonly workspace: string };

// `found`: the facts of each address. `reason`: why it stopped early.
export type Looked = {
  readonly found: ReadonlyMap<string, Cells>;
  readonly count: number;
  readonly reason: string | null;
  readonly book: LookupBook;
};

const LOOKUP_LIMIT_MS = 15_000;
// All the look-ups of one run together, so that the command ends in less than 2 minutes. The next run goes on.
const RUN_LIMIT_MS = 50_000;
const MAX_FAILURES = 3;
const NOT_COUNTED = 'not_counted';
// With no sign-in, no other look-up works. A look-up that cannot be counted is not made.
const ENDS = new Set(['not_authenticated', NOT_COUNTED]);

const lookupsPath = (home: string): string => `${home}/people-lookups.json`;

export const readLookups = async ({ files, home }: LookupDeps): Promise<LookupBook> => {
  const text = await files.readText(lookupsPath(home));
  return text.ok ? parseLookups(text.value) : NO_LOOKUPS;
};
export const writeLookups = async ({ files, home }: LookupDeps, book: LookupBook): Promise<Result<true, StepError>> => {
  const written = await files.writeText(lookupsPath(home), renderLookups(book));
  return written.ok ? ok(true) : err({ step: 'people', cause: written.error.kind, message: written.error.message });
};

// `failure`: why the program did not run. `isCounted`: the question is in the count of today.
type Told = { readonly output: string; readonly failure: string | undefined; readonly isCounted: boolean; readonly book: LookupBook };
type Asked = { readonly answer: DirectoryAnswer; readonly book: LookupBook };

// One question to Microsoft 365. It is counted in the file before it starts: so a run that is stopped does not begin the count again. The file
// gets only the count on top of `kept`: what the look-ups found is not in the table yet, so no person is done.
export const ask = async (deps: LookupDeps, args: ReadonlyArray<string>, before: LookupBook, kept: LookupBook): Promise<Told> => {
  const today = dayBefore(deps.clock.now(), 0);
  const count = { day: today, count: (before.day === today ? before.count : 0) + 1 };
  const book = { ...before, ...count };
  const noted = await writeLookups(deps, { ...kept, ...count });
  if (!noted.ok) return { output: '', failure: noted.error.message, isCounted: false, book: before };
  const run = await deps.processes.run(['ask-marcel-office-read', ...args], { cwd: deps.workspace, timeoutMs: LOOKUP_LIMIT_MS, wholeStdout: true });
  return { output: run.ok ? run.value.output : '', failure: run.ok ? undefined : run.error.message, isCounted: true, book };
};
const askPerson = async (deps: LookupDeps, args: ReadonlyArray<string>, before: LookupBook, kept: LookupBook): Promise<Asked> => {
  const { output, failure, isCounted, book } = await ask(deps, args, before, kept);
  return { answer: failure === undefined ? readDirectoryAnswer(output) : { kind: 'failed', code: isCounted ? '' : NOT_COUNTED, message: failure }, book };
};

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
  let noted = book;
  for (const args of OWNER_CALLS) {
    const asked = await askPerson(deps, args, noted, book);
    noted = asked.book;
    answers.push(asked.answer);
    if (asked.answer.kind === 'failed' && ENDS.has(asked.answer.code)) return { book: noted, reason: asked.answer.message };
  }
  const [owner, ...close] = answers;
  const isWhole = answers.every(({ kind }) => kind !== 'failed');
  const facts = {
    ownerDay: isWhole ? today : againTomorrow(now),
    owner: peopleOf(owner)[0]?.id ?? book.owner,
    close: close.some(({ kind }) => kind === 'failed') ? book.close : close.flatMap((answer) => peopleOf(answer).map(({ address }) => address)).filter((address) => address !== ''),
  };
  return { book: { ...noted, ...facts }, reason: null };
};

export const isTimeOver = ({ clock }: LookupDeps, start: Date): boolean => clock.now().getTime() - start.getTime() > RUN_LIMIT_MS;

// `companies`: the domains of the owner. `start`: when the run began, with the look-ups of the owner.
export type LookupPlan = { readonly rows: ReadonlyArray<KeptRow>; readonly companies: ReadonlySet<string>; readonly start: Date; readonly book: LookupBook };
type Progress = { readonly looked: Looked; readonly failures: number };

const after = ({ looked, failures }: Progress, address: string, { answer, book }: Asked, now: Date): Progress => {
  const count = looked.count + 1;
  if (answer.kind === 'failed') {
    const isEnd = ENDS.has(answer.code) || failures + 1 === MAX_FAILURES;
    return { looked: { ...looked, book: failedIn(book, address, now), count, reason: isEnd ? answer.message : null }, failures: failures + 1 };
  }
  const person = peopleOf(answer).at(0);
  if (person === undefined) return { looked: { ...looked, count, book: unknownIn(book, address, now) }, failures: 0 };
  const known = knownIn(book, address, now);
  if (person.id === book.owner) return { looked: { ...looked, count, book: { ...known, mine: [...new Set([...book.mine, address])] } }, failures: 0 };
  return { looked: { ...looked, count, book: known, found: new Map([...looked.found, [address, person.cells]]) }, failures: 0 };
};

// The look-ups of today, one after the other. Three failures in a row, no sign-in or the time limit stop them.
export const lookUp = async (deps: LookupDeps, { rows, companies, start, book }: LookupPlan): Promise<Looked> => {
  const now = deps.clock.now();
  let progress: Progress = { looked: { found: new Map(), count: 0, reason: null, book }, failures: 0 };
  const due = dueLookups(rows, companies, book, now).slice(0, roomOn(book, now));
  for (const address of due) {
    if (isTimeOver(deps, start)) return { ...progress.looked, reason: 'the time for the look-ups of this run is over' };
    progress = after(progress, address, await askPerson(deps, personArguments(address), progress.looked.book, book), now);
    if (progress.looked.reason !== null) break;
  }
  return progress.looked;
};
