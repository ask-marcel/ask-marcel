import type { Receipt } from './plugin-receipt.ts';
import { localOf } from './zone-time.ts';

// What the plan shows of the receipt of the last close. `plan` runs before `done`, so it shows the close before
// this run: what each rule and agent plugin did, and each plugin that failed.

const COUNTED: ReadonlyArray<readonly [string, string]> = [
  ['applied', 'applied'],
  ['not-due', 'not due'],
  ['failed', 'failed'],
];

const countsOf = (receipt: Receipt): string => {
  const parts = COUNTED.flatMap(([result, words]) => {
    const count = receipt.entries.filter((entry) => entry.result === result).length;
    return count === 0 ? [] : `${count} ${words}`;
  });
  return parts.length === 0 ? 'no entry' : parts.join(' · ');
};

// The header line: `Plugins (last close <day> <time>): 3 applied · 2 not due · 1 failed`.
export const receiptLine = (receipt: Receipt | null, zone: string): string => {
  if (receipt === null) return 'Plugins: no receipt yet';
  const local = localOf(receipt.at, zone);
  const what = receipt.noReceipt === null ? countsOf(receipt) : `closed with no receipt (${receipt.noReceipt})`;
  return `Plugins (last close ${local.day} ${local.time}): ${what}`;
};

// One "Need to know" bullet for each plugin that failed at the last close, and one for a close with no receipt.
export const receiptBullets = (receipt: Receipt | null): ReadonlyArray<string> => {
  if (receipt === null) return [];
  const noReceipt = receipt.noReceipt === null ? [] : [`**Plugin** the last close had no receipt: ${receipt.noReceipt}`];
  const failed = receipt.entries.filter((entry) => entry.result === 'failed').map((entry) => `**Plugin** ${entry.name} failed at the last close: ${entry.why ?? ''}`);
  const noPlan = receipt.noPlan === undefined ? [] : [`**No plan** an earlier run read changes and closed with no plan, as you wanted: ${receipt.noPlan}`];
  return [...noPlan, ...noReceipt, ...failed];
};
