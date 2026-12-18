import { mailFactsOf } from '../domain/mail-facts.ts';
import { outputFolders } from '../domain/plugin-outputs.ts';
import type { Plugin } from '../domain/plugin.ts';
import type { RecordedItem } from '../domain/reading-account.ts';
import { accountOf, plainOf } from '../domain/reading-account.ts';
import { bodyHash } from '../domain/reading-cut.ts';
import type { ReadingItem } from '../domain/reading-items.ts';
import { PACK_LIMITS, packName, packsOf, packText } from '../domain/reading-items.ts';
import { kindOfNote } from '../domain/reading-kinds.ts';
import type { ReadingRule } from '../domain/reading-rules.ts';
import { parseReadingRules, ruleName } from '../domain/reading-rules.ts';
import type { NewsRow } from '../domain/reading-sources.ts';
import { hashesOf, itemsOf, jsonLines, newsRowsOf } from '../domain/reading-sources.ts';
import type { Result } from '../domain/result.ts';
import { err, ok } from '../domain/result.ts';
import { runStamp } from '../domain/run-stamp.ts';
import { jsonFieldsOf } from '../domain/utilities/json-fields.ts';
import type { Files } from './ports/files.ts';
import type { Logger } from './ports/logger.ts';
import type { StepError } from './ports/step-error.ts';
import type { Store } from './ports/store.ts';
import { readCollect } from './read-collect.ts';
import { readRunState } from './read-run-state.ts';
import type { Built, Context } from './reading-build.ts';
import { builtOf, HASHED, ordered, textOr, withCarried } from './reading-build.ts';
import type { ReadingHead, ReadingRun } from './reading-run.ts';
import { accountText, readingFolderOf, readReadingRun } from './reading-run.ts';
import { writeFiles } from './write-files.ts';

// `reading`: cuts the exact new text of each news row of the run into items, and puts the items into reading packs.
// A reader reads each pack in full (agents/reader.md). Only a skip rule of the owner keeps an item from a reader.

export type ReadingSummary = {
  readonly stamp: string;
  readonly baseline: boolean;
  readonly folder: string;
  readonly items: number;
  readonly toRead: number;
  readonly skipped: number;
  readonly resaves: number;
  readonly carried: number;
  readonly overCap: number;
  readonly lostPruned: number;
  readonly packs: ReadonlyArray<string>;
};

export type ReadingDeps = {
  readonly files: Files;
  readonly store: Store;
  readonly logger: Logger;
  readonly home: string;
  readonly storeFolder: string;
  readonly workspace: string;
  readonly plugins: ReadonlyArray<Plugin>;
};

// `after`: the run folder of phase 1. Phase 2 reads only what changed after the collect of phase 1, and again each
// item that phase 1 did not read.
export type Reading = (collectFile: string, after?: string) => Promise<Result<ReadingSummary, StepError>>;

export const READING_RULES = 'memory/reading-rules.md';
export const UNREAD = 'state/reading-unread.jsonl';
export const NOTES_HASH = 'state/notes-hash.jsonl';
const fail = (cause: string, message: string): Result<never, StepError> => err({ step: 'reading', cause, message });

const readRules = async (deps: ReadingDeps): Promise<Result<ReadonlyArray<ReadingRule>, StepError>> => {
  const text = await deps.files.readText(`${deps.home}/${READING_RULES}`);
  if (!text.ok) return text.error.kind === 'not-found' ? ok([]) : fail('read-failed', text.error.message);
  const rules = parseReadingRules(text.value);
  return rules.ok ? rules : fail('invalid-reading-rules', `${rules.error.message}. Correct the file: \`check\` shows each line.`);
};

type Earlier = { readonly until: string; readonly ids: ReadonlySet<string>; readonly unread: ReadonlyArray<ReadingItem> };

// The items of phase 1 that a reader did not read, with their state: they are read again in phase 2.
const earlierOf = (run: ReadingRun): Earlier => {
  const notRead = new Set(run.account.notRead.map((one) => one.id));
  const unread = run.items.filter((item) => notRead.has(item.id)).map((item) => plainOf(item));
  return { until: run.head.until, ids: new Set(run.items.map((item) => item.id)), unread };
};

const isAfter = (row: NewsRow, earlier: Earlier | undefined): boolean => earlier === undefined || row.source === 'mail' || Date.parse(row.at) > Date.parse(earlier.until);

const contextOf = async (deps: ReadingDeps, rules: ReadonlyArray<ReadingRule>, cursor: string): Promise<Result<Context, StepError>> => {
  const listing = await deps.store.listFiles(deps.storeFolder);
  if (!listing.ok) return fail('read-failed', listing.error.message);
  return ok({
    cursor,
    rules,
    mails: mailFactsOf(await textOr(deps.files, `${deps.storeFolder}/Mailbox/_meta/messages.jsonl`)),
    listing: listing.value,
    hashes: hashesOf(await textOr(deps.files, `${deps.home}/${NOTES_HASH}`)),
    outputs: outputFolders(deps.plugins, deps.workspace),
  });
};

const summaryOf = (head: ReadingHead, folder: string, items: ReadonlyArray<RecordedItem>, packs: ReadonlyArray<string>): ReadingSummary => {
  const count = (state: RecordedItem['state']): number => items.filter((item) => item.state === state).length;
  return {
    stamp: head.run,
    baseline: head.baseline,
    folder,
    items: items.length,
    toRead: count('to-read'),
    skipped: count('skipped'),
    resaves: count('resave'),
    carried: items.filter((item) => item.carried !== null && item.state !== 'lost-pruned').length,
    overCap: count('over-cap'),
    lostPruned: count('lost-pruned'),
    packs,
  };
};

// Writes the folder: the items, the packs, the hashes of the notes, then the account (nothing read yet).
const writeReading = async (
  deps: ReadingDeps,
  head: ReadingHead,
  items: ReadonlyArray<RecordedItem>,
  hashes: ReadonlyArray<Built['hash']>
): Promise<Result<ReadingSummary, StepError>> => {
  const folder = readingFolderOf(`${deps.home}/runs/${head.run}`);
  const toRead = items.filter((item) => item.state === 'to-read');
  const { packs, overCap } = packsOf(toRead, PACK_LIMITS);
  const over = new Set(overCap.map((item) => item.id));
  const recorded = items.map((item) => (over.has(item.id) ? { ...item, state: 'over-cap' as const } : item));
  const byId = new Map(recorded.map((item) => [item.id, item] as const));
  const packFiles = packs.map((pack) => {
    const name = packName(pack.number);
    return [`${folder}/${name}.md`, packText(name, pack, byId)] as const;
  });
  const full = { ...head, packs: packs.length };
  const account = accountOf(full, recorded, new Map());
  const written = await writeFiles(deps.files, 'writeReading', [
    [`${folder}/items.jsonl`, jsonLines(recorded)],
    ...packFiles,
    [`${folder}/hashes.jsonl`, jsonLines(hashes.filter((hash) => hash !== undefined))],
    [`${folder}/account.json`, accountText(full, account)],
  ]);
  if (!written.ok) return written;
  const summary = summaryOf(
    full,
    folder,
    recorded,
    packFiles.map(([path]) => path)
  );
  deps.logger.info('reading.written', { items: summary.items, toRead: summary.toRead, skipped: summary.skipped, packs: packs.length, overCap: summary.overCap });
  return ok(summary);
};

// The first run is the baseline: no item. Its hashes of the notes are the first snapshot (written by `done`).
const baselineHashes = async (deps: ReadingDeps): Promise<ReadonlyArray<Built['hash']>> => {
  const listing = await deps.store.listFiles(deps.storeFolder);
  const notes = (listing.ok ? listing.value : []).filter((file) => file.path.endsWith('.md') && !file.path.startsWith('_') && HASHED.has(kindOfNote(file.path)));
  const hashes: Array<Built['hash']> = [];
  for (const note of notes) {
    const text = await deps.files.readText(`${deps.storeFolder}/${note.path}`);
    if (text.ok) hashes.push({ path: note.path, hash: bodyHash(text.value) });
  }
  return hashes;
};

const readEarlier = async (deps: ReadingDeps, after: string | undefined): Promise<Result<Earlier | undefined, StepError>> => {
  if (after === undefined) return ok(undefined);
  const run = await readReadingRun(deps.files, after);
  if (!run.ok) return run;
  return run.value === undefined ? fail('no-earlier-reading', `no reading in ${after}: run \`reading\` in phase 1 first`) : ok(earlierOf(run.value));
};

const newItems = async (deps: ReadingDeps, context: Context, rows: ReadonlyArray<NewsRow>): Promise<ReadonlyArray<Built>> => {
  const built: Built[] = [];
  for (const row of rows) {
    const one = await builtOf(deps, context, row);
    if (one !== undefined) built.push(one);
  }
  return built;
};

const readNews = async (deps: ReadingDeps, run: string): Promise<Result<{ readonly baseline: boolean; readonly rows: ReadonlyArray<NewsRow> }, StepError>> => {
  const summary = await deps.files.readText(`${run}/changes-summary.json`);
  if (!summary.ok) return fail('no-changes', `no ${run}/changes-summary.json: run \`changes\` first`);
  const baseline = jsonFieldsOf(summary.value)['baseline'] === true;
  return ok({ baseline, rows: baseline ? [] : newsRowsOf(await textOr(deps.files, `${run}/changes.jsonl`)) });
};

type Start = {
  readonly head: ReadingHead;
  readonly rules: ReadonlyArray<ReadingRule>;
  readonly rows: ReadonlyArray<NewsRow>;
  // Undefined for the baseline: no cursor yet.
  readonly cursor: string | undefined;
};

const startOf = async (deps: ReadingDeps, collectFile: string): Promise<Result<Start, StepError>> => {
  const collected = await readCollect(deps.files, collectFile);
  if (!collected.ok) return collected;
  const stamp = runStamp(new Date(collected.value.record.startedAt));
  const rules = await readRules(deps);
  if (!rules.ok) return rules;
  const news = await readNews(deps, `${deps.home}/runs/${stamp}`);
  if (!news.ok) return news;
  const state = await readRunState(deps.files, deps.home);
  if (!state.ok) return state;
  const cursor = news.value.baseline ? undefined : state.value?.cursor;
  const head = { run: stamp, baseline: cursor === undefined, packs: 0, rules: rules.value.map((rule) => ruleName(rule)), until: collected.value.record.endedAt };
  return ok({ head, rules: rules.value, rows: news.value.rows, cursor });
};

const readNew = async (deps: ReadingDeps, start: Start & { readonly cursor: string }, earlier: Earlier | undefined): Promise<Result<ReadingSummary, StepError>> => {
  const context = await contextOf(deps, start.rules, earlier?.until ?? start.cursor);
  if (!context.ok) return context;
  const rows = start.rows.filter((row) => isAfter(row, earlier));
  const all = await newItems(deps, context.value, rows);
  const built = all.filter((one) => earlier === undefined || !earlier.ids.has(one.item.id));
  const carried = earlier?.unread ?? itemsOf(await textOr(deps.files, `${deps.home}/${UNREAD}`));
  const carriedItems = await withCarried(deps, context.value, carried);
  const known = new Set(carriedItems.map((item) => item.id));
  const fresh = ordered(built.map((one) => one.item).filter((item) => !known.has(item.id)));
  return writeReading(
    deps,
    start.head,
    [...carriedItems, ...fresh],
    built.map((one) => one.hash)
  );
};

export const createReading =
  (deps: ReadingDeps): Reading =>
  async (collectFile, after) => {
    const start = await startOf(deps, collectFile);
    if (!start.ok) return start;
    const { cursor } = start.value;
    if (cursor === undefined) return writeReading(deps, start.value.head, [], await baselineHashes(deps));
    const earlier = await readEarlier(deps, after);
    if (!earlier.ok) return earlier;
    return readNew(deps, { ...start.value, cursor }, earlier.value);
  };
