import type { Result } from '../domain/result.ts';
import { err, ok } from '../domain/result.ts';
import type { PeopleSummary } from '../use-cases/people.ts';
import type { ProcessError, ProcessRun } from '../use-cases/ports/processes.ts';
import type { StepError } from '../use-cases/ports/step-error.ts';
import type { FilesFake } from './files-fake.ts';
import { createLoggerFake } from './logger-fake.ts';
import { NOW, runsOf } from './mail-lines.ts';
import type { ProcessesFake } from './processes-fake.ts';
import { createProcessesFake } from './processes-fake.ts';
import { HOME } from './table-world.ts';

// Microsoft 365 as `ask-marcel-office-read` answers it, in its own JSON form.
type Outcome = Result<ProcessRun, ProcessError>;
type Answers = Readonly<Record<string, Outcome>>;

const PROGRAM = 'ask-marcel-office-read';
const FIELDS = '--select=id,displayName,mail,userPrincipalName,jobTitle,department';
export const LOOKUPS = `${HOME}/people-lookups.json`;
export const OWNER_LINE = `${PROGRAM} get-current-user --select=id,displayName --output=json`;
export const MANAGER_LINE = `${PROGRAM} get-my-manager ${FIELDS} --output=json`;
export const REPORTS_LINE = `${PROGRAM} list-my-direct-reports ${FIELDS} --output=json`;
export const lineOf = (address: string): string => `${PROGRAM} get-user --user-id=${address} ${FIELDS} --expand=manager($select=id,displayName) --output=json`;

export const data = (value: unknown): Outcome => ok({ exitCode: 0, output: JSON.stringify({ ok: true, data: value }) });
export const refused = (error: string, errorCode?: string): Outcome =>
  ok({ exitCode: 1, output: JSON.stringify({ ok: false, error, ...(errorCode !== undefined && { errorCode }) }) });
export const NOBODY = refused('Resource does not exist', 'Request_ResourceNotFound');
export const NO_SIGN_IN = refused('The token helper gave no token', 'not_authenticated');
export const SLOW: Outcome = err({ kind: 'timed-out', message: 'no answer after 15 seconds' });

export const user = (id: string, name: string, more: Readonly<Record<string, unknown>> = {}): Readonly<Record<string, unknown>> => ({ id, displayName: name, ...more });
// The owner, with no manager and no reports.
export const ALONE: Answers = {
  [OWNER_LINE]: data(user('owner', 'Alex Owner')),
  [MANAGER_LINE]: data({ manager: null, note: 'signed-in user has no manager set in the directory' }),
  [REPORTS_LINE]: data({ value: [] }),
};

export const runWith = async (
  files: FilesFake,
  answers: Answers,
  now = NOW
): Promise<{ readonly processes: ProcessesFake; readonly result: Result<PeopleSummary, StepError>; readonly asked: ReadonlyArray<string> }> => {
  const processes = createProcessesFake({ ...ALONE, ...answers });
  const result = await runsOf(files, now, createLoggerFake(), processes);
  const asked = processes.started.flatMap(({ command }) => command.filter((part) => part.startsWith('--user-id=')).map((part) => part.slice('--user-id='.length)));
  return { processes, result, asked };
};

// The addresses that a run looks up.
export const askedIn = async (files: FilesFake, answers: Answers, now = NOW): Promise<ReadonlyArray<string>> => {
  const { asked } = await runWith(files, answers, now);
  return asked;
};
