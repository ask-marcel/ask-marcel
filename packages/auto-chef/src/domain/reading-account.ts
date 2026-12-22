import type { ReadingItem } from './reading-items.ts';
import type { ReadingKind } from './reading-kinds.ts';
import { KIND_ORDER } from './reading-kinds.ts';
import type { ReadOutcome } from './reading-receipt.ts';

// The reading account of a run: for each kind, what was new, read, skipped by a rule of the owner, a re-save, or not
// read. `reading` writes it with nothing read yet, `reading-check` writes it again from the receipt, `done` carries the
// items not read to the next run, and `plan` shows it.

// `to-read`: in a pack. `over-cap`: no pack after the cap of a run. `lost-pruned`: a carried item that the store no
// longer has.
export type ItemState = 'to-read' | 'skipped' | 'resave' | 'over-cap' | 'lost-pruned';
export type RecordedItem = ReadingItem & { readonly state: ItemState; readonly rule: string | null };

export type KindRow = {
  readonly kind: ReadingKind;
  readonly new: number;
  readonly carriedIn: number;
  readonly read: number;
  readonly skipped: number;
  readonly resaves: number;
  readonly notRead: number;
};
export type NotRead = { readonly id: string; readonly kind: ReadingKind; readonly title: string; readonly source: string; readonly cause: string; readonly runs: number };
export type ReadingAccount = {
  readonly run: string;
  readonly baseline: boolean;
  readonly packs: number;
  readonly kinds: ReadonlyArray<KindRow>;
  readonly rules: ReadonlyArray<{ readonly rule: string; readonly count: number }>;
  readonly attachments: { readonly listedNotRead: number; readonly sentToReader: number };
  readonly notRead: ReadonlyArray<NotRead>;
  readonly lostPruned: ReadonlyArray<{ readonly id: string; readonly kind: ReadingKind; readonly title: string }>;
};

export const OVER_CAP = 'over the cap of 40 packs in one run';
const NOT_YET = 'not read yet';

const causeOf = (item: RecordedItem, outcome: ReadOutcome | undefined): string | undefined => {
  if (item.state === 'over-cap') return OVER_CAP;
  if (item.state !== 'to-read') return undefined;
  if (outcome === undefined) return NOT_YET;
  return outcome.read ? undefined : outcome.cause;
};

const rowOf = (kind: ReadingKind, items: ReadonlyArray<RecordedItem>, outcomes: ReadonlyMap<string, ReadOutcome>): KindRow => {
  const mine = items.filter((item) => item.kind === kind && item.state !== 'lost-pruned');
  const count = (test: (item: RecordedItem) => boolean): number => mine.filter((item) => test(item)).length;
  return {
    kind,
    new: count((item) => item.carried === null),
    carriedIn: count((item) => item.carried !== null),
    read: count((item) => outcomes.get(item.id)?.read === true && item.state === 'to-read'),
    skipped: count((item) => item.state === 'skipped'),
    resaves: count((item) => item.state === 'resave'),
    notRead: count((item) => causeOf(item, outcomes.get(item.id)) !== undefined),
  };
};

const attachmentsOf = (items: ReadonlyArray<RecordedItem>, outcomes: ReadonlyMap<string, ReadOutcome>): ReadingAccount['attachments'] => {
  const read = items.flatMap((item) => {
    const outcome = outcomes.get(item.id);
    return item.state === 'to-read' && outcome?.read === true && item.attachments.length > 0 ? { item, needed: outcome.attachmentsNeeded } : [];
  });
  return {
    listedNotRead: read.filter((one) => !one.needed).reduce((sum, one) => sum + one.item.attachments.length, 0),
    sentToReader: read.filter((one) => one.needed).length,
  };
};

// `rules`: the name of each rule of the owner, so that a rule that skipped nothing shows with 0.
export const accountOf = (
  head: { readonly run: string; readonly baseline: boolean; readonly packs: number; readonly rules: ReadonlyArray<string> },
  items: ReadonlyArray<RecordedItem>,
  outcomes: ReadonlyMap<string, ReadOutcome>
): ReadingAccount => ({
  ...head,
  kinds: KIND_ORDER.filter((kind) => items.some((item) => item.kind === kind && item.state !== 'lost-pruned')).map((kind) => rowOf(kind, items, outcomes)),
  rules: head.rules.map((rule) => ({ rule, count: items.filter((item) => item.rule === rule).length })),
  attachments: attachmentsOf(items, outcomes),
  notRead: items.flatMap((item) => {
    const cause = causeOf(item, outcomes.get(item.id));
    return cause === undefined ? [] : { id: item.id, kind: item.kind, title: item.title, source: item.source, cause, runs: item.runs + 1 };
  }),
  lostPruned: items.filter((item) => item.state === 'lost-pruned').map((item) => ({ id: item.id, kind: item.kind, title: item.title })),
});

// The item with no state and no rule: as the next run gets it.
export const plainOf = (item: RecordedItem): ReadingItem => ({
  id: item.id,
  kind: item.kind,
  source: item.source,
  title: item.title,
  at: item.at,
  text: item.text,
  attachments: item.attachments,
  marks: item.marks,
  carried: item.carried,
  runs: item.runs,
});

// The items that the next run reads first: each item not read, with the count of runs that did not read it.
export const carriedOf = (items: ReadonlyArray<RecordedItem>, account: ReadingAccount, run: string): ReadonlyArray<ReadingItem> => {
  const runs = new Map(account.notRead.map((one) => [one.id, one.runs]));
  return items.flatMap((item) => {
    const count = runs.get(item.id);
    return count === undefined ? [] : { ...plainOf(item), carried: item.carried ?? run, runs: count };
  });
};

// The lines that the triage reads: one for each item that a reader read, then the items not read.
export const verdictsText = (items: ReadonlyArray<RecordedItem>, outcomes: ReadonlyMap<string, ReadOutcome>, account: ReadingAccount): string => {
  const read = items.flatMap((item) => {
    const outcome = outcomes.get(item.id);
    if (item.state !== 'to-read' || outcome?.read !== true) return [];
    const flag = outcome.attachmentsNeeded ? ' | attachment: read needed' : '';
    return `- ${item.id} | ${item.kind} | ${outcome.verdict} | ${item.title} | ${outcome.reason} | ${item.source}${flag}`;
  });
  const notRead = account.notRead.map((one) => `- ${one.id} | ${one.kind} | ${one.title} | ${one.cause} | ${one.source}`);
  return [`# Reader verdicts, run ${account.run}`, '', '## Read', '', ...read, '', '## Not read (carried to the next run)', '', ...notRead, ''].join('\n');
};
