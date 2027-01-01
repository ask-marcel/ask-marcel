import type { CollectRecord } from '../domain/collect-record.ts';
import type { AccountedPlugin, Receipt, ReceiptEntry, ReceiptFile } from '../domain/plugin-receipt.ts';
import { checkReceipt, parseReceipt, parseReceiptInput, receiptFilesOf, receiptOf, receiptText } from '../domain/plugin-receipt.ts';
import type { Result } from '../domain/result.ts';
import { err, ok } from '../domain/result.ts';
import type { RunState } from '../domain/run-state.ts';
import { indexCopyPath, runStamp } from '../domain/run-stamp.ts';
import { jsonFieldsOf } from '../domain/utilities/json-fields.ts';
import type { Files } from './ports/files.ts';
import type { Logger } from './ports/logger.ts';
import type { StepError } from './ports/step-error.ts';
import type { Collected } from './read-collect.ts';
import { readCollect } from './read-collect.ts';
import { readRunState } from './read-run-state.ts';
import { isOtherRun, runCollectPath, toldOf } from './open-runs.ts';
import { writeFiles } from './write-files.ts';
import { closeCutChats } from './cut-chats.ts';
import { closeOldLists } from './old-lists.ts';
import { closeChatGap } from './failed-sources.ts';
import { closePlaces } from './find-no-access.ts';
import { closeFirstCopy } from './first-copy-news.ts';
import { closeLookBack } from './look-back.ts';
import { closeWaitingMail } from './waiting-mail.ts';
import { closeZoneLines } from './zone-news.ts';

// `moved`: the cursor moved to the end of the collect. Not moved: a store sync was running at collect, the cursor
// stays where it was (null before the first run), and the next run reads the same changes again.
export type DoneSummary =
  | {
      readonly moved: true;
      readonly cursor: string;
      // Null on the first run: there was no cursor before.
      readonly previousCursor: string | null;
      readonly snapshot: string;
      readonly collectFile: string;
      readonly stateFile: string;
      // The receipt of the run: what the run did with each rule and agent plugin.
      readonly receiptFile: string;
    }
  | { readonly moved: false; readonly cursor: string | null; readonly previousCursor: string | null; readonly reason: string };

const KEPT = 'a store sync was running at collect: the cursor stays, and the next run reads these changes again';
const RECEIPT_ONLY = 'the run was closed before: only the receipt is new';

// `plugins`: the rule and agent plugins of the folder now, with the hash of each file. `agentPlugins`: the names of the
// agent plugins, which must name their files. A path of a file is from the workspace, or a full path.
export type DoneDeps = {
  readonly files: Files;
  readonly logger: Logger;
  readonly home: string;
  readonly workspace: string;
  readonly storeFolder: string;
  readonly plugins: ReadonlyArray<AccountedPlugin>;
  readonly agentPlugins: ReadonlyArray<string>;
  // The names of the plugins that wait for the yes of the owner.
  readonly waiting?: ReadonlyArray<string>;
};

// `pluginsFile`: the receipt input of the run (`--plugins`). `noReceipt`: the reason of a close by hand (`--no-receipt`).
// `noPlan`: why the owner wants no plan of this run (`--no-plan`).
export type CloseOptions = { readonly pluginsFile: string | null; readonly noReceipt: string | null; readonly noPlan?: string };

// Takes the path of the JSON that `collect` printed.
export type Done = (collectFile: string, close?: CloseOptions) => Promise<Result<DoneSummary, StepError>>;

const NO_CLOSE_OPTIONS: CloseOptions = { pluginsFile: null, noReceipt: null };

const refuse = (cause: string, message: string): Result<never, StepError> => err({ step: 'done', cause, message });

// The cursor moves only after a collect that updated the store, and never back.
const checkMove = (record: CollectRecord, state: RunState | undefined): Result<undefined, StepError> => {
  if (!record.ok) return refuse('store-not-updated', 'the store was not updated: sign in again, then run collect');
  if (state !== undefined && Date.parse(record.endedAt) < Date.parse(state.cursor))
    return refuse('old-collect', `the collect ended at ${record.endedAt}, before the cursor ${state.cursor}: the cursor never moves back`);
  return ok(undefined);
};

const entriesOf = async (deps: DoneDeps, pluginsFile: string | null): Promise<Result<ReadonlyArray<ReceiptEntry>, StepError>> => {
  if (pluginsFile === null) return ok([]);
  const text = await deps.files.readText(pluginsFile);
  if (!text.ok) return refuse(text.error.kind, text.error.message);
  const entries = parseReceiptInput(text.value);
  return entries.ok ? entries : refuse('invalid-receipt', `${pluginsFile}: ${entries.error.message}`);
};

// `changes` keeps its summary in the run folder: with nothing new, only the `always` plugins need an entry.
const nothingNewIn = async (deps: DoneDeps, run: string): Promise<boolean> => {
  const text = await deps.files.readText(`${run}/changes-summary.json`);
  return text.ok && jsonFieldsOf(text.value)['nothingNew'] === true;
};

// Why a file is not a file that this run left, or undefined when it is: it is there, and it changed after the start of
// the collect.
const fileProblem = async (files: Files, { plugin, path }: ReceiptFile, startedAt: string): Promise<string | undefined> => {
  const at = path.lastIndexOf('/');
  const entries = await files.listEntries(path.slice(0, at));
  const named = `${plugin}: files names ${path}`;
  if (!entries.ok && entries.error.kind !== 'not-found') return `${named}: ${entries.error.message}`;
  const found = entries.ok ? entries.value.find((entry) => entry.name === path.slice(at + 1) && !entry.isFolder) : undefined;
  if (found === undefined) return `${named}, and there is no such file`;
  return Date.parse(found.modifiedAt) < Date.parse(startedAt) ? `${named}, and it did not change after the start of the collect (${startedAt})` : undefined;
};

const checkFiles = async (deps: DoneDeps, entries: ReadonlyArray<ReceiptEntry>, startedAt: string): Promise<Result<undefined, StepError>> => {
  const named = receiptFilesOf(entries, deps.agentPlugins, deps.workspace);
  if (!named.ok) return refuse('invalid-receipt', named.error.message);
  const problems = await Promise.all(named.value.map(async (file) => fileProblem(deps.files, file, startedAt)));
  const problem = problems.find((one) => one !== undefined);
  return problem === undefined ? ok(undefined) : refuse('invalid-receipt', problem);
};

// A reason for no plan stays in the receipt until a plan could show it: a run with nothing new closes with no plan too.
const withNoPlan = async ({ files, home }: DoneDeps, receipt: Receipt, run: string, noPlan: string | undefined): Promise<Receipt> => {
  if (noPlan !== undefined) return { ...receipt, noPlan };
  const plan = await files.readText(`${run}/moves.json`);
  const last = await files.readText(`${home}/plugins-applied.json`);
  const earlier = plan.ok || !last.ok ? undefined : parseReceipt(last.value)?.noPlan;
  return earlier === undefined ? receipt : { ...receipt, noPlan: earlier };
};

// Each rule and agent plugin needs an entry with the hash of its file now, unless the owner closes by hand.
const receiptFor = async (deps: DoneDeps, collected: Collected, close: CloseOptions): Promise<Result<Receipt, StepError>> => {
  const at = collected.record.endedAt;
  if (close.noReceipt !== null) return ok(receiptOf(at, deps.plugins, [], close.noReceipt));
  const entries = await entriesOf(deps, close.pluginsFile);
  if (!entries.ok) return entries;
  const run = `${deps.home}/runs/${runStamp(new Date(collected.record.startedAt))}`;
  const checked = checkReceipt(entries.value, deps.plugins, await nothingNewIn(deps, run), deps.waiting);
  if (!checked.ok) return refuse('invalid-receipt', checked.error.message);
  const files = await checkFiles(deps, entries.value, collected.record.startedAt);
  return files.ok ? ok(receiptOf(at, deps.plugins, entries.value, null)) : files;
};

const OWN_RUN = 'When your run has a plan, close it with the `collect.json` in its own folder. When it has none, ';
const UNTOLD = {
  'no changes': { why: 'no `changes` ran for it', next: 'run `changes` with this collect first.' },
  'no plan': { why: 'no plan tells its news', next: 'make the plan of this collect first.' },
};

// Another run can have written its collect over the one of this run. When no plan told the news of that collect, a close would
// hide them. With another run beside it, which is open or closed last, the program cannot know whose collect it is. It names no
// run to close: the caller can be a third one. When the owner wants no plan, only an open run counts: the last one has its close.
const checkClose = async (deps: DoneDeps, record: CollectRecord, state: RunState | undefined, noPlan?: string): Promise<Result<undefined, StepError>> => {
  const move = checkMove(record, state);
  if (!move.ok) return move;
  const { startedAt } = record;
  const stamp = runStamp(new Date(startedAt));
  const told = await toldOf(deps.files, deps.home, stamp);
  if (told === 'told' || !(await isOtherRun(deps.files, deps.home, state, stamp, noPlan === undefined ? undefined : 'open'))) return ok(undefined);
  const { why, next } = UNTOLD[told];
  return refuse('not-told', `the collect that started at ${startedAt} cannot close: ${why}, and it can be the one of another run. ${OWN_RUN}${next}`);
};

// The message index as `changes` read it. Another run can have updated the store since then: its new mail is news of the
// next run. A run with no copy (of an older version) takes the index of the store.
const indexOfRun = async (deps: DoneDeps, { startedAt }: CollectRecord): ReturnType<Files['readText']> => {
  const stamp = runStamp(new Date(startedAt));
  const copy = await deps.files.readText(indexCopyPath(deps.home, stamp));
  return copy.ok || copy.error.kind !== 'not-found' ? copy : deps.files.readText(`${deps.storeFolder}/Mailbox/_meta/messages.jsonl`);
};

const close = async (deps: DoneDeps, collected: Collected, state: RunState | undefined, receipt: Receipt): Promise<Result<DoneSummary, StepError>> => {
  const index = await indexOfRun(deps, collected.record);
  if (!index.ok) return err({ step: 'copySnapshot', cause: index.error.kind, message: index.error.message });
  const stamp = runStamp(new Date(collected.record.startedAt));
  const summary = { moved: true as const, cursor: collected.record.endedAt, previousCursor: state?.cursor ?? null, snapshot: `state/messages-${stamp}.jsonl` };
  const paths = { collectFile: runCollectPath(deps.home, stamp), stateFile: `${deps.home}/state.json`, receiptFile: `${deps.home}/runs/${stamp}/plugins-applied.json` };
  // With no `restAsOf`, the file has no such field.
  const next = { cursor: summary.cursor, snapshot: summary.snapshot, restAsOf: collected.record.restAsOf } satisfies Record<keyof RunState, string | undefined>;
  const stateText = `${JSON.stringify(next, undefined, 2)}\n`;
  // The state file is written last: a stop before it leaves the old cursor with its old snapshot.
  const written = await writeFiles(deps.files, 'writeRun', [
    [`${deps.home}/${summary.snapshot}`, index.value],
    [paths.collectFile, collected.text],
    [paths.receiptFile, receiptText(receipt)],
    [`${deps.home}/plugins-applied.json`, receiptText(receipt)],
    [paths.stateFile, stateText],
  ]);
  if (!written.ok) return written;
  // The snapshot has it now. A copy that stays goes with its run folder.
  await deps.files.remove(indexCopyPath(deps.home, stamp));
  await closeZoneLines(deps.files, deps.home, collected.record);
  await closePlaces(deps.files, deps.home, collected.record.startedAt);
  await closeCutChats(deps.files, deps.home, collected.record.startedAt);
  await closeWaitingMail(deps.files, deps.home, collected.record.startedAt);
  await closeOldLists(deps, collected.record.startedAt);
  await closeChatGap(deps.files, deps.home, collected.record.startedAt);
  await closeFirstCopy(deps.files, deps.home, collected.record.startedAt);
  await closeLookBack(deps.files, deps.home, { startedAt: collected.record.startedAt, folder: `${deps.home}/runs/${stamp}` });
  deps.logger.info('run.done', { firstRun: state === undefined, entries: receipt.entries.length, noReceipt: receipt.noReceipt !== null });
  return ok({ ...summary, ...paths });
};

// Phase 2 with no new collect closes the collect of phase 1 again: the cursor is already at its end. Only the receipt
// is new. The cursor stays, and the message index is not copied again: a copy after the collect would hide the mail
// that came after it from the next `changes`.
const isClosed = (record: CollectRecord, state: RunState | undefined): boolean => state !== undefined && Date.parse(record.endedAt) === Date.parse(state.cursor);

const receiptOnly = async (deps: DoneDeps, collected: Collected, cursor: string, receipt: Receipt): Promise<Result<DoneSummary, StepError>> => {
  const stamp = runStamp(new Date(collected.record.startedAt));
  const written = await writeFiles(deps.files, 'writeRun', [
    [`${deps.home}/runs/${stamp}/plugins-applied.json`, receiptText(receipt)],
    [`${deps.home}/plugins-applied.json`, receiptText(receipt)],
  ]);
  if (!written.ok) return written;
  await closeZoneLines(deps.files, deps.home, collected.record);
  await closePlaces(deps.files, deps.home, collected.record.startedAt);
  deps.logger.info('run.receipt', { entries: receipt.entries.length, noReceipt: receipt.noReceipt !== null });
  return ok({ moved: false, cursor, previousCursor: cursor, reason: RECEIPT_ONLY });
};

export const createDone =
  (deps: DoneDeps): Done =>
  async (collectFile, options = NO_CLOSE_OPTIONS) => {
    const collected = await readCollect(deps.files, collectFile);
    if (!collected.ok) return collected;
    const state = await readRunState(deps.files, deps.home);
    if (!state.ok) return state;
    if (collected.value.record.storeBusy) {
      deps.logger.info('run.kept', { reason: 'store-busy' });
      const cursor = state.value?.cursor ?? null;
      return ok({ moved: false, cursor, previousCursor: cursor, reason: KEPT });
    }
    const check = await checkClose(deps, collected.value.record, state.value, options.noPlan);
    if (!check.ok) return check;
    const receipt = await receiptFor(deps, collected.value, options);
    if (!receipt.ok) return receipt;
    const { record } = collected.value;
    const kept = await withNoPlan(deps, receipt.value, `${deps.home}/runs/${runStamp(new Date(record.startedAt))}`, options.noPlan);
    return isClosed(record, state.value) ? receiptOnly(deps, collected.value, record.endedAt, kept) : close(deps, collected.value, state.value, kept);
  };
