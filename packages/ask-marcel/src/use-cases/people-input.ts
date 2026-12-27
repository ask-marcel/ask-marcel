import { parseApart, renderApart } from '../domain/apart-file.ts';
import { aboveQuote } from '../domain/mail-words.ts';
import { metInMails } from '../domain/met-people.ts';
import type { NamedMail } from '../domain/named-mails.ts';
import { namedMails } from '../domain/named-mails.ts';
import type { MailProof, Pair, PeopleApplied, Proofs, Refused } from '../domain/people-changes.ts';
import { applyPeopleOps } from '../domain/people-changes.ts';
import { withoutOldFacts } from '../domain/people-list.ts';
import type { PeopleOp } from '../domain/people-ops.ts';
import { parsePeopleOps } from '../domain/people-ops.ts';
import type { Result } from '../domain/result.ts';
import { err, ok } from '../domain/result.ts';
import { updateTable } from './kept-table.ts';
import { PEOPLE_TABLE } from './people-place.ts';
import type { Files } from './ports/files.ts';
import type { Logger } from './ports/logger.ts';
import type { StepError } from './ports/step-error.ts';
import type { Store } from './ports/store.ts';

export type PeopleInputDeps = {
  readonly files: Files;
  // The ask-marcel-office-sync store, read only: the program reads each mail that shows a fact itself.
  readonly store: Store;
  readonly logger: Logger;
  readonly home: string;
  readonly storeFolder: string;
};

export type PeopleInputSummary = { readonly file: string; readonly people: number; readonly done: number; readonly refused: ReadonlyArray<Refused> };

type Place = { readonly files: Files; readonly home: string };

const STEP = 'people';
const apartPath = (home: string): string => `${home}/people-apart.json`;

export const readApart = async ({ files, home }: Place): Promise<Result<ReadonlyArray<Pair>, StepError>> => {
  const text = await files.readText(apartPath(home));
  if (!text.ok) return text.error.kind === 'not-found' ? ok([]) : err({ step: STEP, cause: text.error.kind, message: text.error.message });
  const pairs = parseApart(text.value);
  return pairs.ok ? pairs : err({ step: STEP, cause: 'invalid-state', message: `cannot read ${apartPath(home)}: ${pairs.error}. Nothing is changed` });
};

// Nothing to write when the file says it already.
const writeApart = async ({ files, home }: Place, known: ReadonlyArray<Pair>, pairs: ReadonlyArray<Pair>): Promise<Result<true, StepError>> => {
  if (renderApart(pairs) === renderApart(known)) return ok(true);
  const written = await files.writeText(apartPath(home), renderApart(pairs));
  return written.ok ? ok(true) : err({ step: STEP, cause: written.error.kind, message: written.error.message });
};

const proofIn = async ({ store, storeFolder }: PeopleInputDeps, { key, from, day, note, position, messageId }: NamedMail): Promise<ReadonlyArray<readonly [string, MailProof]>> => {
  const text = await store.readMessageText(`${storeFolder}/${note}`, position, messageId);
  return text.ok ? [[key, { from, day, text: aboveQuote(text.value) }]] : [];
};

// The mails that the operations name. One that is not there, or that the owner sent, is not in the map: its operation is refused.
const mailsOf = async (deps: PeopleInputDeps, ops: ReadonlyArray<PeopleOp>): Promise<Result<Proofs, StepError>> => {
  const named = new Set(ops.flatMap((op) => ('message' in op && op.message !== undefined ? op.message : [])));
  if (named.size === 0) return ok({ mails: new Map(), owners: new Set() });
  const index = await deps.files.readText(`${deps.storeFolder}/Mailbox/_meta/messages.jsonl`);
  if (!index.ok) return err({ step: STEP, cause: index.error.kind, message: `cannot read the mail that shows a fact: ${index.error.message}` });
  const mails = await Promise.all(namedMails(index.value, named).map(async (mail) => proofIn(deps, mail)));
  return ok({ mails: new Map(mails.flat()), owners: metInMails(index.value).owners });
};

// Does the operations of the file on the list. Each one is done or refused, and `refused` says why.
export const applyPeopleInput = async (deps: PeopleInputDeps, inputFile: string): Promise<Result<PeopleInputSummary, StepError>> => {
  const { files, home } = deps;
  const input = await files.readText(inputFile);
  if (!input.ok) return err({ step: STEP, cause: input.error.kind, message: input.error.message });
  const ops = parsePeopleOps(input.value);
  if (!ops.ok) return err({ step: STEP, cause: 'invalid-operation', message: ops.error });
  const mails = await mailsOf(deps, ops.value);
  if (!mails.ok) return mails;
  const apart = await readApart(deps);
  if (!apart.ok) return apart;
  // A "no" of the owner is on the disk before the table changes. A stop after that leaves a "no" too much, never one too few.
  const table = { files, home, spec: PEOPLE_TABLE };
  const before = await updateTable(table, withoutOldFacts);
  if (!before.ok) return before;
  const first = applyPeopleOps({ book: before.value.book, apart: apart.value }, ops.value, mails.value).apart;
  const all = [...apart.value, ...first.filter((pair) => !apart.value.includes(pair))];
  const noted = await writeApart(deps, apart.value, all);
  if (!noted.ok) return noted;
  const after: { applied: Omit<PeopleApplied, 'book'> } = { applied: { apart: all, refused: [] } };
  const updated = await updateTable(table, (book) => {
    const applied = applyPeopleOps({ book, apart: apart.value }, ops.value, mails.value);
    after.applied = applied;
    return applied.book;
  });
  if (!updated.ok) return updated;
  const { apart: pairs, refused } = after.applied;
  const written = await writeApart(deps, all, pairs);
  if (!written.ok) return err({ ...written.error, message: `The list is changed, but ${apartPath(home)} still has an old "no" of the owner: ${written.error.message}` });
  const counts = { people: updated.value.book.rows.length, done: ops.value.length - refused.length };
  deps.logger.info('people.changed', { ...counts, refused: refused.length });
  return ok({ file: `${home}/${PEOPLE_TABLE.file}`, ...counts, refused });
};
