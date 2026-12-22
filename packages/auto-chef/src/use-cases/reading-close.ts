import { carriedOf } from '../domain/reading-account.ts';
import { hashesOf, hashLines, jsonLines } from '../domain/reading-sources.ts';
import type { Result } from '../domain/result.ts';
import { ok } from '../domain/result.ts';
import { nextRulesSeen, rulesSeenOf } from '../domain/rules-seen.ts';
import type { Files } from './ports/files.ts';
import type { StepError } from './ports/step-error.ts';
import { readingFolderOf, readReadingRun } from './reading-run.ts';
import { NOTES_HASH, UNREAD } from './reading.ts';

export const RULES_SEEN = 'state/reading-rules-seen.json';

const textOr = async (files: Files, path: string): Promise<string> => {
  const text = await files.readText(path);
  return text.ok ? text.value : '';
};

// What `done` writes for the reading account when the cursor moves: the items not read (the next run reads them
// first), the hash snapshot of the notes, and the record of the skip rules. A run with no reading keeps the old files.
export const readingCloseWrites = async (files: Files, home: string, run: string, at: string): Promise<Result<ReadonlyArray<readonly [string, string]>, StepError>> => {
  const reading = await readReadingRun(files, run);
  if (!reading.ok) return reading;
  if (reading.value === undefined) return ok([]);
  const { items, account, head } = reading.value;
  const old = hashesOf(await textOr(files, `${home}/${NOTES_HASH}`));
  const fresh = hashesOf(await textOr(files, `${readingFolderOf(run)}/hashes.jsonl`));
  const hashes = new Map([...old, ...fresh]);
  const seen = rulesSeenOf(await textOr(files, `${home}/${RULES_SEEN}`));
  return ok([
    [`${home}/${UNREAD}`, jsonLines(carriedOf(items, account, head.run))],
    [`${home}/${NOTES_HASH}`, hashLines(hashes)],
    [`${home}/${RULES_SEEN}`, nextRulesSeen(seen, account.rules, at)],
  ]);
};
