import { dayBefore } from '../domain/calendar-day.ts';
import { metInMails } from '../domain/met-people.ts';
import { peopleAfter } from '../domain/people-list.ts';
import { PEOPLE_COLUMNS, PEOPLE_HEAD, peopleKeysOf } from '../domain/people-table.ts';
import type { RowBook } from '../domain/row-book.ts';
import type { Result } from '../domain/result.ts';
import { err, ok } from '../domain/result.ts';
import type { TableSpec } from './kept-table.ts';
import { updateTable } from './kept-table.ts';
import type { Clock } from './ports/clock.ts';
import type { Files } from './ports/files.ts';
import type { Logger } from './ports/logger.ts';
import type { StepError } from './ports/step-error.ts';

export type PeopleDeps = { readonly files: Files; readonly clock: Clock; readonly logger: Logger; readonly home: string; readonly storeFolder: string };

// `counted` is false when the store has no mail index: then nobody comes in and nobody leaves.
export type PeopleSummary = { readonly file: string; readonly people: number; readonly added: number; readonly left: number; readonly counted: boolean };

export type People = { readonly refresh: () => Promise<Result<PeopleSummary, StepError>> };

const STEP = 'people';
const COUNTED_DAYS = 90;

export const PEOPLE_TABLE: TableSpec = {
  step: STEP,
  file: 'memory/people.md',
  state: 'people-state.json',
  head: PEOPLE_HEAD,
  columns: PEOPLE_COLUMNS,
  keysOf: peopleKeysOf,
};

const refresh = async (deps: PeopleDeps): Promise<Result<PeopleSummary, StepError>> => {
  const index = await deps.files.readText(`${deps.storeFolder}/Mailbox/_meta/messages.jsonl`);
  if (!index.ok && index.error.kind !== 'not-found') return err({ step: STEP, cause: index.error.kind, message: index.error.message });
  const contacts = index.ok ? { ...metInMails(index.value), since: dayBefore(deps.clock.now(), COUNTED_DAYS) } : undefined;
  const count = { added: 0, left: 0 };
  const change = (book: RowBook): RowBook => {
    if (contacts === undefined) return book;
    const after = peopleAfter(book, contacts);
    Object.assign(count, { added: after.added, left: after.left });
    return after.book;
  };
  const updated = await updateTable({ files: deps.files, home: deps.home, spec: PEOPLE_TABLE }, change);
  if (!updated.ok) return updated;
  const counts = { people: updated.value.book.rows.length, ...count, counted: index.ok };
  deps.logger.info('people.counted', counts);
  return ok({ file: `${deps.home}/${PEOPLE_TABLE.file}`, ...counts });
};

export const createPeople = (deps: PeopleDeps): People => ({ refresh: async () => refresh(deps) });
