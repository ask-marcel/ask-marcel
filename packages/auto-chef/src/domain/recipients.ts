import type { DraftMatch } from './learn-diff.ts';
import type { IndexedMessage, Recipient } from './message-index.ts';
import type { DraftShot } from './snapshot-input.ts';

type Field = Recipient['field'];
type Person = { readonly address: string; readonly name?: string };

// The people whom the owner added to a draft, removed from it, or moved between To and Cc.
export type RecipientFact = {
  readonly kind: 'draft-recipients';
  readonly id: string;
  readonly subject: string;
  readonly added: ReadonlyArray<Person & { readonly field: Field }>;
  readonly removed: ReadonlyArray<Person & { readonly field: Field }>;
  readonly moved: ReadonlyArray<Person & { readonly from: Field; readonly to: Field }>;
};

type Place = Pick<Recipient, 'address' | 'field'>;

const ADDRESS = /^[^\s@<>]+@[^\s@<>]+$/;
const sameAddress = (left: string, right: string): boolean => left.toLowerCase() === right.toLowerCase();

// The name of the newest message that has one. The store writes the address in place of a name that Microsoft 365 does
// not give. With no name, the fact has the address only.
const personOf = (address: string, index: ReadonlyArray<IndexedMessage>): Person => {
  const newestFirst = index.toSorted((left, right) => right.utc.localeCompare(left.utc));
  const name = newestFirst
    .flatMap((message) => message.recipients ?? [])
    .find((one) => sameAddress(one.address, address) && one.name !== '' && !sameAddress(one.name, address))?.name;
  return { address, ...(name !== undefined && { name }) };
};

const without = (places: ReadonlyArray<Place>, others: ReadonlyArray<Place>): ReadonlyArray<Place> =>
  places.filter((one, at) => {
    const isSame = (other: Place): boolean => other.field === one.field && sameAddress(other.address, one.address);
    return others.every((other) => !isSame(other)) && places.findIndex((other) => isSame(other)) === at;
  });

const isIn = (places: ReadonlyArray<Place>, one: Place): boolean => places.some((other) => sameAddress(other.address, one.address));

// No fact when nobody can compare: a store that keeps no Cc, or an address that is not a mail address on one side (the
// store can hold an internal form of Exchange). A mail that was found by its subject only can be another mail.
export const recipientFact = (draft: DraftShot, match: DraftMatch, index: ReadonlyArray<IndexedMessage>): RecipientFact | undefined => {
  if ((match.kind !== 'sent' && match.kind !== 'unsent') || match.message.key !== draft.internetMessageId) return undefined;
  const now = match.message.recipients;
  const before: ReadonlyArray<Place> = [...draft.to.map((address) => ({ address, field: 'to' as const })), ...draft.cc.map((address) => ({ address, field: 'cc' as const }))];
  if (now === undefined || [...before, ...now].some(({ address }) => !ADDRESS.test(address))) return undefined;
  const [gone, come] = [without(before, now), without(now, before)];
  if (gone.length + come.length === 0) return undefined;
  const named = ({ address, field }: Place): Person & { readonly field: Field } => ({ ...personOf(address, index), field });
  return {
    kind: 'draft-recipients',
    id: draft.id,
    subject: draft.subject,
    added: come.filter((one) => !isIn(gone, one)).map((one) => named(one)),
    removed: gone.filter((one) => !isIn(come, one)).map((one) => named(one)),
    moved: come.filter((one) => isIn(gone, one)).map(({ address, field }) => ({ ...personOf(address, index), from: field === 'to' ? 'cc' : 'to', to: field })),
  };
};
