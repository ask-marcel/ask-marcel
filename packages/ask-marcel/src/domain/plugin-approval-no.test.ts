import { describe, expect, it } from 'bun:test';
import type { Approval } from './plugin-approval.ts';
import { approvalsText, refusalOf } from './plugin-approval.ts';

const FILES = [{ path: 'tools/orders.ts', hash: 'a' }];
const ANSWER: Approval = { name: 'orders', at: '2026-12-30T08:00:00.000Z', files: FILES };

describe('the no of the owner to a plugin', () => {
  it('holds for the plugin of its name only, also when another one has the same files', () => {
    expect(refusalOf('orders', FILES, [ANSWER])).toEqual(ANSWER);
    expect(refusalOf('tickets', FILES, [ANSWER])).toBeUndefined();
  });

  it('is a list in the file of the answers only when there is one', () => {
    const [yes, no] = [approvalsText([ANSWER]), approvalsText([], [ANSWER])];
    expect(JSON.parse(yes)).toEqual({ version: 1, plugins: [ANSWER] });
    expect(JSON.parse(no)).toEqual({ version: 1, plugins: [], refused: [ANSWER] });
  });
});
