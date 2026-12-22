import type { ReadingAccount, RecordedItem } from '../domain/reading-account.ts';
import { accountOf } from '../domain/reading-account.ts';
import { PACK_LIMITS } from '../domain/reading-items.ts';
import type { ReadOutcome, ReceiptLine } from '../domain/reading-receipt.ts';
import { outcomeOf, parseReceiptLines } from '../domain/reading-receipt.ts';
import { recordedOf } from '../domain/reading-sources.ts';
import type { Result } from '../domain/result.ts';
import { err, ok } from '../domain/result.ts';
import { jsonFieldsOf } from '../domain/utilities/json-fields.ts';
import type { Files } from './ports/files.ts';
import type { StepError } from './ports/step-error.ts';

// The reading folder of a run, as `reading` wrote it and the readers filled it: the items, the head of the account,
// and the receipt files. `reading-check`, `done`, `plan` and a phase 2 read it with this one reader.

export const readingFolderOf = (run: string): string => `${run}/reading`;

// `until`: the end of the collect of the run. A phase 2 reads only what changed after it.
export type ReadingHead = { readonly run: string; readonly baseline: boolean; readonly packs: number; readonly rules: ReadonlyArray<string>; readonly until: string };

export type ReadingRun = {
  readonly head: ReadingHead;
  readonly items: ReadonlyArray<RecordedItem>;
  readonly outcomes: ReadonlyMap<string, ReadOutcome>;
  readonly account: ReadingAccount;
  // The names of the files of the reading folder.
  readonly names: ReadonlyArray<string>;
};

const RECEIPT = /^read-(r?)(\d+)\.jsonl$/;

export const isRetryPack = (name: string): boolean => /^pack-r\d+\.md$/.test(name);

// A rule of the account is `{ rule, count }`.
const ruleNameOf = (rule: unknown): string => String(typeof rule === 'object' && rule !== null && 'rule' in rule ? rule.rule : rule);

const headOf = (text: string): ReadingHead => {
  const fields = jsonFieldsOf(text);
  const rules = Array.isArray(fields['rules']) ? fields['rules'].map((rule: unknown) => ruleNameOf(rule)) : [];
  return {
    run: typeof fields['run'] === 'string' ? fields['run'] : '',
    baseline: fields['baseline'] === true,
    packs: typeof fields['packs'] === 'number' ? fields['packs'] : 0,
    rules,
    until: typeof fields['until'] === 'string' ? fields['until'] : '',
  };
};

// The receipt files in their order: the packs first, then the retry packs, so that a second reader wins.
const receiptNames = (names: ReadonlyArray<string>): ReadonlyArray<string> =>
  names
    .flatMap((name) => {
      const match = RECEIPT.exec(name);
      return match === null ? [] : { name, order: (match[1] === 'r' ? 1_000_000 : 0) + Number(match[2]) };
    })
    .toSorted((left, right) => left.order - right.order)
    .map((one) => one.name);

export const accountText = (head: ReadingHead, account: ReadingAccount): string => `${JSON.stringify({ ...account, until: head.until }, null, 2)}\n`;

const failed = (path: string, message: string): Result<never, StepError> => err({ step: 'readReading', cause: 'read-failed', message: `cannot read ${path}: ${message}` });

// No items file: `reading` did not run for this run. A file that is there and cannot be read is a failure.
export const readReadingRun = async (files: Files, run: string): Promise<Result<ReadingRun | undefined, StepError>> => {
  const folder = readingFolderOf(run);
  const itemsText = await files.readText(`${folder}/items.jsonl`);
  if (!itemsText.ok) return itemsText.error.kind === 'not-found' ? ok(undefined) : failed(`${folder}/items.jsonl`, itemsText.error.message);
  const headText = await files.readText(`${folder}/account.json`);
  if (!headText.ok) return failed(`${folder}/account.json`, headText.error.message);
  const listed = await files.listFileNames(folder);
  const names = listed.ok ? listed.value : [];
  const lines: ReceiptLine[] = [];
  for (const name of receiptNames(names)) {
    const text = await files.readText(`${folder}/${name}`);
    if (!text.ok) return failed(`${folder}/${name}`, text.error.message);
    lines.push(...parseReceiptLines(text.value));
  }
  const head = headOf(headText.value);
  const items = recordedOf(itemsText.value);
  const outcomes = new Map(items.filter((item) => item.state === 'to-read').map((item) => [item.id, outcomeOf(item, lines, PACK_LIMITS.words)] as const));
  return ok({ head, items, outcomes, account: accountOf(head, items, outcomes), names });
};
