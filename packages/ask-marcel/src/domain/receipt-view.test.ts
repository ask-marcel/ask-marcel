import { describe, expect, it } from 'bun:test';
import type { Receipt, ReceiptEntry } from './plugin-receipt.ts';
import { receiptBullets, receiptLine } from './receipt-view.ts';

const ZONE = 'Asia/Singapore';
const entry = (name: string, result: string, why: string | null = null): ReceiptEntry => ({ name, hash: 'aaaaaaaaaaaa', result, proof: result === 'applied' ? 'done' : null, why });
const receipt = (entries: ReadonlyArray<ReceiptEntry>, noReceipt: string | null = null): Receipt => ({ at: '2026-12-08T01:10:00.000Z', noReceipt, plugins: [], entries });

describe('the receipt of the last close in the plan', () => {
  it('R5: the header line counts each result of the last close, in the zone of the plan', () => {
    const all = receipt([
      entry('a', 'applied'),
      entry('b', 'applied'),
      entry('c', 'applied'),
      entry('d', 'not-due', 'later'),
      entry('e', 'not-due', 'later'),
      entry('f', 'failed', 'locked'),
    ]);

    expect(receiptLine(all, ZONE)).toBe('Plugins (last close 2026-12-08 09:10): 3 applied · 2 not due · 1 failed');
    const oneNotDue = receipt([entry('d', 'not-due', 'later')]);
    expect(receiptLine(oneNotDue, ZONE)).toBe('Plugins (last close 2026-12-08 09:10): 1 not due');
    expect(receiptLine(receipt([]), ZONE)).toBe('Plugins (last close 2026-12-08 09:10): no entry');
  });

  it('P12: a close by hand gives its reason; no receipt at all says so', () => {
    const byHand = receipt([], 'the owner closed by hand');
    expect(receiptLine(byHand, ZONE)).toBe('Plugins (last close 2026-12-08 09:10): closed with no receipt (the owner closed by hand)');
    expect(receiptLine(null, ZONE)).toBe('Plugins: no receipt yet');
  });

  it('P12 and P13: one Need to know bullet for a close with no receipt and for each failed plugin', () => {
    const both = receipt([entry('a', 'applied'), entry('f', 'failed', 'the task is locked')], 'closed by hand');
    const onlyApplied = receipt([entry('a', 'applied')]);
    expect(receiptBullets(both)).toEqual(['**Plugin** the last close had no receipt: closed by hand', '**Plugin** f failed at the last close: the task is locked']);
    expect(receiptBullets(onlyApplied)).toEqual([]);
    expect(receiptBullets(null)).toEqual([]);
  });
});
