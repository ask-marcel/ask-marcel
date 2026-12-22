import { describe, expect, it } from 'bun:test';
import type { RecordedItem } from './reading-account.ts';
import { accountOf, carriedOf, OVER_CAP, verdictsText } from './reading-account.ts';
import type { ReadOutcome } from './reading-receipt.ts';

const item = (id: string, more: Partial<RecordedItem> = {}): RecordedItem => ({
  id,
  kind: 'mail',
  source: `Mailbox/${id}.md`,
  title: `Title ${id}`,
  at: '2026-12-18T08:00:00Z',
  text: 'text of the item',
  attachments: [],
  marks: [],
  carried: null,
  runs: 0,
  state: 'to-read',
  rule: null,
  ...more,
});

const READ: ReadOutcome = { read: true, verdict: 'action', reason: 'asks to sign', attachmentsNeeded: false };
const HEAD = { run: '2026-12-18T07-00-00Z', baseline: false, packs: 2, rules: ['mail | from | noreply@example.com', 'chat | chat | Bot'] };

const ITEMS: ReadonlyArray<RecordedItem> = [
  item('m1', { attachments: ['offer.pdf (120 KB)', 'terms.pdf (40 KB)'] }),
  item('m2', { attachments: ['form.pdf (10 KB)'] }),
  item('m3', { state: 'skipped', rule: 'mail | from | noreply@example.com' }),
  item('m4', { carried: '2026-12-17T07-00-00Z', runs: 2 }),
  item('d1', { kind: 'document', state: 'resave' }),
  item('d2', { kind: 'document', state: 'over-cap' }),
  item('c1', { kind: 'chat', state: 'lost-pruned', carried: '2026-12-16T07-00-00Z', runs: 1 }),
];

const OUTCOMES = new Map<string, ReadOutcome>([
  ['m1', READ],
  ['m2', { ...READ, verdict: 'decision', attachmentsNeeded: true }],
  ['m4', { read: false, cause: 'no receipt line for the item' }],
]);

describe('the reading account', () => {
  it('counts each kind: new, carried in, read, skipped by a rule, re-saves and not read', () => {
    expect(accountOf(HEAD, ITEMS, OUTCOMES).kinds).toEqual([
      { kind: 'mail', new: 3, carriedIn: 1, read: 2, skipped: 1, resaves: 0, notRead: 1 },
      { kind: 'document', new: 2, carriedIn: 0, read: 0, skipped: 0, resaves: 1, notRead: 1 },
    ]);
  });

  it('counts each rule of the owner, also a rule that skipped nothing', () => {
    expect(accountOf(HEAD, ITEMS, OUTCOMES).rules).toEqual([
      { rule: 'mail | from | noreply@example.com', count: 1 },
      { rule: 'chat | chat | Bot', count: 0 },
    ]);
  });

  it('lists each item not read with its cause and the count of runs that did not read it, and the items lost to a prune', () => {
    const account = accountOf(HEAD, ITEMS, OUTCOMES);

    expect(account.notRead).toEqual([
      { id: 'm4', kind: 'mail', title: 'Title m4', source: 'Mailbox/m4.md', cause: 'no receipt line for the item', runs: 3 },
      { id: 'd2', kind: 'document', title: 'Title d2', source: 'Mailbox/d2.md', cause: OVER_CAP, runs: 1 },
    ]);
    expect(account.lostPruned).toEqual([{ id: 'c1', kind: 'chat', title: 'Title c1' }]);
  });

  it('says not read yet before the receipt', () => {
    expect(accountOf(HEAD, [item('m1')], new Map()).notRead.map((one) => one.cause)).toEqual(['not read yet']);
  });

  it('counts the attachments that were listed and not read, and the items sent to the document reader', () => {
    expect(accountOf(HEAD, ITEMS, OUTCOMES).attachments).toEqual({ listedNotRead: 2, sentToReader: 1 });
  });
});

describe('the carry-over', () => {
  it('gives each item not read, with the run that first had it and its count of runs', () => {
    const account = accountOf(HEAD, ITEMS, OUTCOMES);

    expect(carriedOf(ITEMS, account, HEAD.run).map((one) => [one.id, one.carried, one.runs, 'state' in one])).toEqual([
      ['m4', '2026-12-17T07-00-00Z', 3, false],
      ['d2', HEAD.run, 1, false],
    ]);
  });
});

describe('the verdicts for the triage', () => {
  it('give one line for each item read, the attachment flag, and the items not read', () => {
    const account = accountOf(HEAD, ITEMS, OUTCOMES);

    expect(verdictsText(ITEMS, OUTCOMES, account).split('\n')).toEqual([
      '# Reader verdicts, run 2026-12-18T07-00-00Z',
      '',
      '## Read',
      '',
      '- m1 | mail | action | Title m1 | asks to sign | Mailbox/m1.md',
      '- m2 | mail | decision | Title m2 | asks to sign | Mailbox/m2.md | attachment: read needed',
      '',
      '## Not read (carried to the next run)',
      '',
      '- m4 | mail | Title m4 | no receipt line for the item | Mailbox/m4.md',
      `- d2 | document | Title d2 | ${OVER_CAP} | Mailbox/d2.md`,
      '',
    ]);
  });
});

describe('the reading account, in more cases', () => {
  it('names the cap of packs in the cause of an item over it', () => {
    expect(OVER_CAP).toBe('over the cap of 40 packs in one run');
  });

  it('does not count a carried item lost to a prune in the row of its kind', () => {
    const items = [item('m1'), item('m2', { state: 'lost-pruned', carried: '2026-12-16T07-00-00Z', runs: 1 })];

    expect(accountOf(HEAD, items, new Map()).kinds).toEqual([{ kind: 'mail', new: 1, carriedIn: 0, read: 0, skipped: 0, resaves: 0, notRead: 1 }]);
  });

  it('uses only the outcome of an item to read, and sends to the document reader only an item with attachments', () => {
    const items = [item('m1', { state: 'resave', attachments: ['a.pdf (1 KB)'] }), item('m2'), item('m3')];
    const outcomes = new Map<string, ReadOutcome>([
      ['m1', { ...READ, attachmentsNeeded: true }],
      ['m3', { ...READ, attachmentsNeeded: true }],
    ]);
    const account = accountOf(HEAD, items, outcomes);
    const lines = verdictsText(items, outcomes, account).split('\n');

    expect([account.kinds[0]?.read, account.attachments]).toEqual([1, { listedNotRead: 0, sentToReader: 0 }]);
    expect(lines.slice(lines.indexOf('## Read') + 2, lines.indexOf('## Not read (carried to the next run)') - 1)).toEqual([
      '- m3 | mail | action | Title m3 | asks to sign | Mailbox/m3.md | attachment: read needed',
    ]);
  });
});
