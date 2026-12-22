import { tableOf } from './plan-tables.ts';
import type { ReadingAccount } from './reading-account.ts';
import { PACK_LIMITS } from './reading-items.ts';

// What the plan shows of the reading account of the run: one header line, one table by kind, and the items that the
// owner must know (not read in 3 runs, lost to a prune). `quiet`: the skip rules that skipped nothing in 30 days.
export type ReadingView = { readonly account: ReadingAccount; readonly quiet: ReadonlyArray<string> };

export const NEED_TO_KNOW_RUNS = 3;

// The pinned decant cuts the quoted part of each mail and group post: no reader can read it. The owner must know
// this until decant keeps the quoted part (proposal of the reading account, section 8).
export const QUOTED_NOT_READ = 'Quoted parts of mails: not read. The store does not keep the quoted part of a mail, so a reader read only its own text.';

const MAIL_KINDS: ReadonlySet<string> = new Set(['mail', 'group-mail']);

const sumOf = (account: ReadingAccount, field: 'new' | 'carriedIn' | 'read' | 'skipped' | 'resaves' | 'notRead'): number => account.kinds.reduce((sum, row) => sum + row[field], 0);

export const readingLine = (view: ReadingView): string => {
  const { account } = view;
  if (account.baseline) return 'Reading: first run, the store is the baseline. No item to read.';
  const total = sumOf(account, 'new') + sumOf(account, 'carriedIn');
  const overCap = account.notRead.filter((one) => one.cause.startsWith('over the cap')).length;
  const cap = overCap === 0 ? '' : `, ${overCap} over the cap of ${PACK_LIMITS.packs} packs`;
  return `Reading: ${total} items. Read ${sumOf(account, 'read')} · Skipped by your rules ${sumOf(account, 'skipped')} · Re-saves ${sumOf(account, 'resaves')} · Not read ${sumOf(account, 'notRead')} (carried to the next run${cap})`;
};

const attachmentsLine = (account: ReadingAccount): ReadonlyArray<string> => {
  const { listedNotRead, sentToReader } = account.attachments;
  return listedNotRead + sentToReader === 0 ? [] : [`Attachments: ${listedNotRead} listed and not read · ${sentToReader} items sent to the document reader`];
};

// The reading account as a section of the plan, or none for the baseline.
export const readingSection = (view: ReadingView): string | undefined => {
  const { account } = view;
  if (account.baseline) return undefined;
  const rows = account.kinds.map((row) => [row.kind, String(row.new), String(row.carriedIn), String(row.read), String(row.skipped), String(row.resaves), String(row.notRead)]);
  const table = rows.length === 0 ? 'Nothing to read.' : tableOf(['Kind', 'New', 'Carried in', 'Read', 'Skipped', 'Re-saves', 'Not read'], rows);
  const rules = account.rules.map((rule) => `- Skip rule \`${rule.rule}\`: ${rule.count}`);
  const quiet = view.quiet.map((rule) => `- Warning: the skip rule \`${rule}\` skipped nothing in 30 days. It stays until you remove it.`);
  const quoted = account.kinds.some((row) => MAIL_KINDS.has(row.kind)) ? [`- ${QUOTED_NOT_READ}`] : [];
  const extra = [...attachmentsLine(account).map((line) => `- ${line}`), ...quoted, ...rules, ...quiet];
  return [`## Reading account (${account.packs} packs)`, table, ...(extra.length === 0 ? [] : [extra.join('\n')])].join('\n\n');
};

// The items that the owner must know: not read in 3 runs or more, and lost to a prune (shown one time).
export const readingNeedToKnow = (view: ReadingView): ReadonlyArray<string> => [
  ...view.account.notRead
    .filter((one) => one.runs >= NEED_TO_KNOW_RUNS)
    .map((one) => `Not read in ${one.runs} runs: ${one.kind} "${one.title}" (${one.source}). Cause: ${one.cause}.`),
  ...view.account.lostPruned.map((one) => `Lost: a prune deleted the source of ${one.kind} "${one.title}" before a reader read it.`),
];
