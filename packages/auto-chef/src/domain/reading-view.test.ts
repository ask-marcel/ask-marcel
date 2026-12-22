import { describe, expect, it } from 'bun:test';
import type { ReadingAccount } from './reading-account.ts';
import { QUOTED_NOT_READ, readingLine, readingNeedToKnow, readingSection } from './reading-view.ts';

const ACCOUNT: ReadingAccount = {
  run: '2026-12-18T07-00-00Z',
  baseline: false,
  packs: 13,
  kinds: [
    { kind: 'mail', new: 60, carriedIn: 4, read: 50, skipped: 12, resaves: 0, notRead: 2 },
    { kind: 'document', new: 150, carriedIn: 0, read: 38, skipped: 0, resaves: 110, notRead: 2 },
  ],
  rules: [
    { rule: 'mail | from | noreply@example.com', count: 12 },
    { rule: 'chat | chat | Bot', count: 0 },
  ],
  attachments: { listedNotRead: 5, sentToReader: 2 },
  notRead: [
    { id: 'm1', kind: 'mail', title: 'Offer', source: 'Mailbox/threads/a/a.md', cause: 'no receipt line for the item', runs: 3 },
    { id: 'm2', kind: 'mail', title: 'Budget', source: 'Mailbox/threads/b/b.md', cause: 'no receipt line for the item', runs: 1 },
    { id: 'd1', kind: 'document', title: 'Terms', source: 'OneDrive/Terms.md', cause: 'over the cap of 40 packs in one run', runs: 1 },
    { id: 'd2', kind: 'document', title: 'Plan', source: 'OneDrive/Plan.md', cause: 'over the cap of 40 packs in one run', runs: 4 },
  ],
  lostPruned: [{ id: 'c1', kind: 'chat', title: '2026-11-01.md' }],
};

const sectionEnd = (kind: 'group-mail' | 'document'): ReadonlyArray<string> | undefined => {
  const account = { ...ACCOUNT, kinds: [{ kind, new: 1, carriedIn: 0, read: 1, skipped: 0, resaves: 0, notRead: 0 }], rules: [] };
  return readingSection({ account, quiet: [] })?.split('\n').slice(-2);
};

describe('the reading account in the plan', () => {
  it('gives one header line with the counts, and the items over the cap', () => {
    expect(readingLine({ account: ACCOUNT, quiet: [] })).toBe(
      'Reading: 214 items. Read 88 · Skipped by your rules 12 · Re-saves 110 · Not read 4 (carried to the next run, 2 over the cap of 40 packs)'
    );
    expect(readingLine({ account: { ...ACCOUNT, notRead: [] }, quiet: [] })).toContain('Not read 4 (carried to the next run)');
  });

  it('4.4.1 says that the first run reads nothing, and shows no section', () => {
    const baseline = { account: { ...ACCOUNT, baseline: true }, quiet: [] };

    expect([readingLine(baseline), readingSection(baseline)]).toEqual(['Reading: first run, the store is the baseline. No item to read.', undefined]);
  });

  it('4.2.1 and 4.2.5 show a table by kind, the attachments, the count of each skip rule, and a warning for a quiet rule', () => {
    expect(readingSection({ account: ACCOUNT, quiet: ['chat | chat | Bot'] })?.split('\n')).toEqual([
      '## Reading account (13 packs)',
      '',
      '| Kind | New | Carried in | Read | Skipped | Re-saves | Not read |',
      '|---|---|---|---|---|---|---|',
      '| mail | 60 | 4 | 50 | 12 | 0 | 2 |',
      '| document | 150 | 0 | 38 | 0 | 110 | 2 |',
      '',
      '- Attachments: 5 listed and not read · 2 items sent to the document reader',
      `- ${QUOTED_NOT_READ}`,
      '- Skip rule `mail | from | noreply@example.com`: 12',
      '- Skip rule `chat | chat | Bot`: 0',
      '- Warning: the skip rule `chat | chat | Bot` skipped nothing in 30 days. It stays until you remove it.',
    ]);
  });

  it('says that the quoted parts are not read only when the run has a mail or a group mail', () => {
    expect([sectionEnd('group-mail'), sectionEnd('document')]).toEqual([
      ['- Attachments: 5 listed and not read · 2 items sent to the document reader', `- ${QUOTED_NOT_READ}`],
      ['', '- Attachments: 5 listed and not read · 2 items sent to the document reader'],
    ]);
    expect(QUOTED_NOT_READ).toBe('Quoted parts of mails: not read. The store does not keep the quoted part of a mail, so a reader read only its own text.');
  });

  it('shows a run with nothing to read and no rule as one line', () => {
    const empty = { ...ACCOUNT, kinds: [], rules: [], attachments: { listedNotRead: 0, sentToReader: 0 } };

    expect(readingSection({ account: empty, quiet: [] })).toBe('## Reading account (13 packs)\n\nNothing to read.');
  });

  it('4.3.6 and 4.3.5 name in Need to know each item not read in 3 runs, with its kind and source, and each item lost to a prune', () => {
    expect(readingNeedToKnow({ account: ACCOUNT, quiet: [] })).toEqual([
      'Not read in 3 runs: mail "Offer" (Mailbox/threads/a/a.md). Cause: no receipt line for the item.',
      'Not read in 4 runs: document "Plan" (OneDrive/Plan.md). Cause: over the cap of 40 packs in one run.',
      'Lost: a prune deleted the source of chat "2026-11-01.md" before a reader read it.',
    ]);
  });
});

describe('the attachment line of the reading account', () => {
  it('shows when the count of attachments listed and the count of items sent are the same', () => {
    const account = { ...ACCOUNT, attachments: { listedNotRead: 1, sentToReader: 1 } };

    expect(readingSection({ account, quiet: [] })?.split('\n')).toContain('- Attachments: 1 listed and not read · 1 items sent to the document reader');
  });
});
