import { verdictsText } from '../domain/reading-account.ts';
import { PACK_LIMITS, packsOf, packText } from '../domain/reading-items.ts';
import type { Result } from '../domain/result.ts';
import { err, ok } from '../domain/result.ts';
import { runStamp } from '../domain/run-stamp.ts';
import type { Files } from './ports/files.ts';
import type { Logger } from './ports/logger.ts';
import type { StepError } from './ports/step-error.ts';
import { readCollect } from './read-collect.ts';
import type { ReadingRun } from './reading-run.ts';
import { accountText, isRetryPack, readingFolderOf, readReadingRun } from './reading-run.ts';
import { writeFiles } from './write-files.ts';

// `reading-check`: reads the receipt of the readers against the items. An item is read only when each of its parts
// has a line with a quote that the program finds in its text. The first check writes retry packs for the items that
// are not read, one time: a new reader reads them, and a second check counts them. Then the triage reads `verdicts.md`.

export type ReadingCheckSummary = {
  readonly folder: string;
  readonly toRead: number;
  readonly read: number;
  readonly notRead: number;
  readonly attachmentsToRead: number;
  readonly retryPacks: ReadonlyArray<string>;
  readonly verdictsFile: string;
};

export type ReadingCheckDeps = { readonly files: Files; readonly logger: Logger; readonly home: string };

export type ReadingCheck = (collectFile: string) => Promise<Result<ReadingCheckSummary, StepError>>;

// The retry packs: only for the items in a pack that a reader did not read, never for the items over the cap.
const retryFiles = (run: ReadingRun, folder: string): ReadonlyArray<readonly [string, string]> => {
  if (run.names.some((name) => isRetryPack(name))) return [];
  const notRead = new Set(run.account.notRead.map((one) => one.id));
  const items = run.items.filter((item) => item.state === 'to-read' && notRead.has(item.id));
  const byId = new Map(items.map((item) => [item.id, item] as const));
  return packsOf(items, { ...PACK_LIMITS, packs: Infinity }).packs.map((pack) => {
    const name = `pack-r${String(pack.number).padStart(2, '0')}`;
    return [`${folder}/${name}.md`, packText(name, pack, byId)] as const;
  });
};

export const createReadingCheck =
  (deps: ReadingCheckDeps): ReadingCheck =>
  async (collectFile) => {
    const collected = await readCollect(deps.files, collectFile);
    if (!collected.ok) return collected;
    const runFolder = `${deps.home}/runs/${runStamp(new Date(collected.value.record.startedAt))}`;
    const run = await readReadingRun(deps.files, runFolder);
    if (!run.ok) return run;
    if (run.value === undefined) return err({ step: 'readingCheck', cause: 'no-reading', message: `no reading in ${runFolder}: run \`reading\` first` });
    const folder = readingFolderOf(runFolder);
    const { account, items, outcomes, head } = run.value;
    const retry = retryFiles(run.value, folder);
    const verdictsFile = `${folder}/verdicts.md`;
    const written = await writeFiles(deps.files, 'writeReadingCheck', [
      ...retry,
      [verdictsFile, verdictsText(items, outcomes, account)],
      [`${folder}/account.json`, accountText(head, account)],
    ]);
    if (!written.ok) return written;
    const toRead = items.filter((item) => item.state === 'to-read').length;
    const read = outcomes
      .values()
      .filter((outcome) => outcome.read)
      .toArray().length;
    const summary = {
      folder,
      toRead,
      read,
      notRead: account.notRead.length,
      attachmentsToRead: account.attachments.sentToReader,
      retryPacks: retry.map(([path]) => path),
      verdictsFile,
    };
    deps.logger.info('reading.checked', { toRead, read, notRead: summary.notRead, retryPacks: retry.length });
    return ok(summary);
  };
