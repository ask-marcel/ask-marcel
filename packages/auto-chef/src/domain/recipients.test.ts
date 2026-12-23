import { describe, expect, it } from 'bun:test';
import type { DraftMatch } from './learn-diff.ts';
import type { IndexedMessage, Recipient } from './message-index.ts';
import type { RecipientFact } from './recipients.ts';
import { recipientFact } from './recipients.ts';
import type { DraftShot } from './snapshot-input.ts';

const [ANN, BEN, CARL] = ['ann@example.com', 'ben@example.com', 'carl@example.com'];
const NAMES: Readonly<Record<string, string>> = { [ANN]: 'Ann Example', [BEN]: 'Ben Example' };
const person = (field: Recipient['field'], address: string, name = NAMES[address] ?? address): Recipient => ({ field, address, name });

const DRAFT: DraftShot = { id: 'draft-1', internetMessageId: '<d1@mail>', subject: 'Offer', to: [ANN], cc: [BEN], text: 'Hello' };
const message = (recipients: ReadonlyArray<Recipient> | undefined, fields: Partial<IndexedMessage> = {}): IndexedMessage => ({
  key: '<d1@mail>',
  utc: '2026-12-20T09:00:00Z',
  direction: 'draft',
  from: 'Owner',
  subject: 'Offer',
  folder: 'Drafts',
  flag: '',
  categories: [],
  importance: 'normal',
  note: 'Mailbox/note.md',
  to: [],
  position: '1/1',
  ...(recipients !== undefined && { recipients }),
  ...fields,
});

type Setup = { readonly draft?: Partial<DraftShot>; readonly others?: ReadonlyArray<IndexedMessage>; readonly fields?: Partial<IndexedMessage> };
const factFor = (now: ReadonlyArray<Recipient> | undefined, { draft = {}, others = [], fields = {} }: Setup = {}): ReturnType<typeof recipientFact> => {
  const found = message(now, fields);
  return recipientFact({ ...DRAFT, ...draft }, { kind: 'unsent', message: found }, [...others, found]);
};
const FACT: RecipientFact = { kind: 'draft-recipients', id: 'draft-1', subject: 'Offer', added: [], removed: [], moved: [] };

describe('the recipients that the owner changed in a draft', () => {
  it('an added, a removed and a moved recipient are one fact, with the names of the store', () => {
    const carl = { address: CARL, name: 'Carl Example' };
    const added = factFor([person('to', ANN), person('cc', BEN), person('cc', CARL, carl.name)]);
    const other = message([person('cc', ANN)], { key: '<other@mail>' });
    const all = factFor([person('to', BEN), person('to', CARL, carl.name)], { others: [other] });

    expect(added).toEqual({ ...FACT, added: [{ ...carl, field: 'cc' }] });
    expect(all).toEqual({
      ...FACT,
      added: [{ ...carl, field: 'to' }],
      removed: [{ address: ANN, name: 'Ann Example', field: 'to' }],
      moved: [{ address: BEN, name: 'Ben Example', from: 'cc', to: 'to' }],
    });
  });

  it('a person who goes from To to Cc is moved the other way', () => {
    expect(factFor([person('cc', ANN), person('cc', BEN)])).toEqual({ ...FACT, moved: [{ address: ANN, name: 'Ann Example', from: 'to', to: 'cc' }] });
  });

  it('a person whose name the store does not have is named by the address only', () => {
    const fact = factFor([person('to', ANN), person('cc', CARL)]);

    expect(fact).toStrictEqual({ ...FACT, added: [{ address: CARL, field: 'cc' }], removed: [{ address: BEN, field: 'cc' }] });
  });

  it('the name of a person who is gone is the one of the newest message, whatever the case of the address', () => {
    const old = message([person('to', 'Ben@Example.com', 'Ben Old')], { key: '<o1@mail>', utc: '2026-12-01T09:00:00Z' });
    const newer = message([person('cc', 'BEN@example.com', 'Ben New')], { key: '<o2@mail>', utc: '2026-12-10T09:00:00Z' });
    const empty = message([person('cc', BEN, '')], { key: '<o4@mail>', utc: '2026-12-16T09:00:00Z' });
    const noName = message([person('cc', BEN, BEN)], { key: '<o3@mail>', utc: '2026-12-15T09:00:00Z' });

    for (const others of [
      [old, newer, noName, empty],
      [empty, noName, newer, old],
    ])
      expect(factFor([person('to', ANN)], { others })?.removed).toEqual([{ address: BEN, name: 'Ben New', field: 'cc' }]);
  });

  it('a person in both fields who leaves one of them is removed there, not moved', () => {
    const fact = factFor([person('to', ANN)], { draft: { cc: [ANN] } });
    const both = factFor([person('to', ANN), person('cc', ANN)], { draft: { cc: [] } });

    expect(fact).toEqual({ ...FACT, removed: [{ address: ANN, name: 'Ann Example', field: 'cc' }] });
    expect(both).toEqual({ ...FACT, added: [{ address: ANN, name: 'Ann Example', field: 'cc' }] });
  });

  it('another order, another case or a recipient named two times is no change, and a new recipient named two times counts once', () => {
    const twice = factFor([person('to', ANN), person('cc', BEN), person('cc', CARL), person('cc', 'Carl@Example.com')]);

    const draft = { to: [ANN, CARL], cc: [BEN] };

    expect(factFor([person('to', CARL), person('cc', 'Ben@Example.com'), person('to', 'ANN@example.com'), person('to', ANN)], { draft })).toBeUndefined();
    expect(twice).toEqual({ ...FACT, added: [{ address: CARL, field: 'cc' }] });
  });
});

describe('recipients that nobody can compare', () => {
  it('give no fact: a store with no Cc, an address of another form in the store or in the snapshot', () => {
    expect(factFor(undefined)).toBeUndefined();
    expect(factFor([person('to', ANN), person('cc', '/o=mail/cn=recipients/cn=ben')])).toBeUndefined();
    expect(factFor([person('to', ANN), person('cc', '')])).toBeUndefined();
    expect(factFor([person('to', ANN)], { draft: { to: ['Ann Example'] } })).toBeUndefined();
    expect(factFor([person('to', ANN)], { draft: { cc: ['Ben Example <ben@example.com>'] } })).toBeUndefined();
  });

  it('give no fact for a mail that was found by its subject only, or for a draft with no message', () => {
    expect(factFor([person('to', CARL)], { fields: { key: '<another@mail>' } })).toBeUndefined();
    const none: ReadonlyArray<DraftMatch> = [{ kind: 'deleted' }, { kind: 'missing' }, { kind: 'no-sure-match' }];
    for (const match of none) expect(recipientFact(DRAFT, match, [message([])])).toBeUndefined();
  });

  it('a sent mail with the key of the draft is compared too', () => {
    const sent = message([person('to', ANN)], { direction: 'sent' });

    expect(recipientFact(DRAFT, { kind: 'sent', message: sent }, [sent])).toEqual({ ...FACT, removed: [{ address: BEN, field: 'cc' }] });
  });
});
