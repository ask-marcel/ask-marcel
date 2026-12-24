import type { DraftFact, DraftMatch, MoveFact } from '../domain/learn-diff.ts';
import { matchDraft, missingFact, moveFacts, textFact } from '../domain/learn-diff.ts';
import type { RecipientFact } from '../domain/recipients.ts';
import { recipientFact } from '../domain/recipients.ts';
import type { IndexedMessage } from '../domain/message-index.ts';
import type { OpenDraft } from '../domain/open-drafts.ts';
import { openDraftsOf } from '../domain/open-drafts.ts';
import type { Result } from '../domain/result.ts';
import { err, ok } from '../domain/result.ts';
import { runStamp } from '../domain/run-stamp.ts';
import { prunedBefore } from '../domain/store-prune.ts';
import type { DraftShot } from '../domain/snapshot-input.ts';
import { draftFileName } from '../domain/snapshot-input.ts';
import type { Clock } from './ports/clock.ts';
import type { Files } from './ports/files.ts';
import type { Logger } from './ports/logger.ts';
import type { StepError } from './ports/step-error.ts';
import type { Store } from './ports/store.ts';
import { NO_MESSAGES, readMessages } from './find-changes.ts';
import { readCollect } from './read-collect.ts';
import { readPruneSetting } from './read-prune-setting.ts';
import { readSnapshots } from './read-snapshot.ts';
import { writeFiles } from './write-files.ts';

// A draft that `diff` can say nothing about. `pruned`: the store does not have it, and the size limit of the store can
// have deleted the sent mail. `unread`: the store note of its message cannot be read. `no-mail`: the store has no mail.
export type NotCompared = { readonly id: string; readonly subject: string; readonly why: 'pruned' | 'unread' | 'no-mail' };
export type DiffSummary = { readonly snapshot: string | null; readonly facts: number; readonly factsFile: string; readonly notCompared?: ReadonlyArray<NotCompared> };
export type DiffDeps = { readonly files: Files; readonly store: Store; readonly clock: Clock; readonly logger: Logger; readonly home: string; readonly storeFolder: string };

// Takes the JSON that `collect` printed: diff runs after the collect, before any draft of this run is touched.
export type Diff = (collectFile: string) => Promise<Result<DiffSummary, StepError>>;

type Judged = { readonly draft: OpenDraft; readonly fact: DraftFact | undefined; readonly recipients?: RecipientFact; readonly why?: NotCompared['why'] };
type Found = { readonly index: ReadonlyArray<IndexedMessage>; readonly limit: number };

// A sent or a deleted draft is closed: tidy deletes its snapshot file 14 days after this time.
const CLOSING: ReadonlySet<string> = new Set(['draft-sent', 'draft-sent-as-drafted', 'draft-deleted']);

// A sent or a kept draft is compared with the text of its message now.
const factOf = async (deps: DiffDeps, draft: DraftShot, match: DraftMatch, signature: string): Promise<Result<DraftFact | undefined, StepError>> => {
  if (match.kind !== 'sent' && match.kind !== 'unsent') return ok(missingFact(draft, match));
  const { note, position, messageId } = match.message;
  const text = await deps.store.readMessageText(`${deps.storeFolder}/${note}`, Number.parseInt(position, 10), messageId);
  return text.ok ? ok(textFact(draft, match, text.value, signature)) : err({ step: 'readMessage', cause: text.error.kind, message: text.error.message });
};

// A note that cannot be read stops the command for a draft of the last run. For an older draft it would stop each run
// until its snapshot is gone, so that draft is passed over and named.
const judgeOne = async (deps: DiffDeps, draft: OpenDraft, match: DraftMatch, index: ReadonlyArray<IndexedMessage>): Promise<Result<Judged, StepError>> => {
  const fact = await factOf(deps, draft.shot, match, draft.signature);
  const recipients = recipientFact(draft.shot, match, index);
  if (fact.ok) return ok({ draft, fact: fact.value, ...(recipients !== undefined && { recipients }) });
  return draft.isOfLastRun ? fact : ok({ draft, fact: undefined, why: 'unread' });
};

// A draft of an older run is followed until it is sent or deleted. While it is unsent, it gives no fact: the change of
// the owner was in the facts of the run after its snapshot, and one edit must not count again in each run. A draft that
// an earlier run marked as missing gives no fact either, until it is back.
const isQuiet = (draft: OpenDraft, match: DraftMatch): boolean => (match.kind === 'unsent' && !draft.isOfLastRun) || (match.kind === 'missing' && draft.wasMissing);

const judge = async (deps: DiffDeps, open: ReadonlyArray<OpenDraft>, { index, limit }: Found): Promise<Result<ReadonlyArray<Judged>, StepError>> => {
  const judged: Judged[] = [];
  const shots = open.map(({ shot }) => shot);
  for (const draft of open) {
    const match = matchDraft(draft.shot, shots, index, draft);
    if (isQuiet(draft, match)) continue;
    const isPruned = match.kind === 'missing' && draft.takenAt < limit;
    const one = isPruned ? ok({ draft, fact: undefined, why: 'pruned' as const }) : await judgeOne(deps, draft, match, index);
    if (!one.ok) return one;
    judged.push(one.value);
  }
  return ok(judged);
};

const json = (value: unknown): string => `${JSON.stringify(value, undefined, 2)}\n`;

// Each copy of a closed draft gets the time, so that no older snapshot opens it again. A draft of an older run with no
// sure match is closed too: its fact comes one time. A missing draft of an older run is marked, and stays open.
const closings = (deps: DiffDeps, judged: ReadonlyArray<Judged>): ReadonlyArray<readonly [string, string]> => {
  const at = deps.clock.now().toISOString();
  return judged.flatMap(({ draft, fact, why }) => {
    const isMissing = why === 'pruned' || fact?.kind === 'draft-missing';
    if ((fact === undefined && !isMissing) || (draft.isOfLastRun && !CLOSING.has(fact?.kind ?? ''))) return [];
    const text = json({ ...draft.shot, [isMissing ? 'missingAt' : 'closedAt']: at });
    return draft.folders.map((folder) => [`${folder}/${draftFileName(draft.shot.id)}`, text] as const);
  });
};

const report = async (
  deps: DiffDeps,
  stamp: string,
  snapshot: string | null,
  facts: ReadonlyArray<DraftFact | RecipientFact | MoveFact>,
  judged: ReadonlyArray<Judged>
): Promise<Result<DiffSummary, StepError>> => {
  const factsFile = `${deps.home}/runs/${stamp}/learn-facts.jsonl`;
  const written = await writeFiles(deps.files, 'writeFacts', [...closings(deps, judged), [factsFile, facts.map((fact) => `${JSON.stringify(fact)}\n`).join('')]]);
  if (!written.ok) return written;
  deps.logger.info('learn.diff', { facts: facts.length });
  const notCompared = judged.flatMap(({ draft, why }) => (why === undefined ? [] : { id: draft.shot.id, subject: draft.shot.subject, why }));
  return ok({ snapshot, facts: facts.length, factsFile, ...(notCompared.length > 0 && { notCompared }) });
};

export const createDiff =
  (deps: DiffDeps): Diff =>
  async (collectFile) => {
    const collected = await readCollect(deps.files, collectFile);
    if (!collected.ok) return collected;
    const stamp = runStamp(new Date(collected.value.record.startedAt));
    const snapshots = await readSnapshots(deps.files, deps.home, stamp);
    if (!snapshots.ok) return snapshots;
    const last = snapshots.value.at(0);
    if (last === undefined) return report(deps, stamp, null, [], []);
    if (Number.isNaN(last.takenAt))
      return err({ step: 'readSnapshot', cause: 'invalid-snapshot', message: `no time in ${last.folder}/meta.json: a sent draft would count as missing` });
    const index = await readMessages(deps);
    if (!index.ok) return index;
    const open = openDraftsOf(snapshots.value, Date.parse(collected.value.record.startedAt));
    // With no mail in the store, nothing says what became of a draft. Each one stays open.
    if (index.value === NO_MESSAGES) {
      const drafts = open.filter(({ isOfLastRun }) => isOfLastRun).map((draft) => ({ draft, fact: undefined, why: 'no-mail' as const }));
      return report(deps, stamp, last.stamp, [], drafts);
    }
    const setting = await readPruneSetting(deps.files, deps.home);
    if (!setting.ok) return setting;
    const limit = setting.value === undefined ? Number.NEGATIVE_INFINITY : prunedBefore(deps.clock.now(), setting.value);
    const judged = await judge(deps, open, { index: index.value.messages, limit });
    if (!judged.ok) return judged;
    const facts = [...judged.value.flatMap(({ fact, recipients }) => [fact ?? [], recipients ?? []].flat()), ...moveFacts(last.moves, index.value.messages)];
    return report(deps, stamp, last.stamp, facts, judged.value);
  };
