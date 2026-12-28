import { jsonFieldsOf } from './utilities/json-fields.ts';

// What `ask-marcel-office-read` answers on the addresses that are no person: the meeting rooms and the groups of the company.

export type AddressPage =
  // `next`: the address of the next page, when there is one.
  { readonly kind: 'page'; readonly addresses: ReadonlyArray<string>; readonly next: string | undefined } | { readonly kind: 'failed' };

const JSON_ANSWER = '--output=json';
export const ROOMS_ARGUMENTS: ReadonlyArray<string> = ['list-rooms', '--top=100', JSON_ANSWER];
export const pageArguments = (next: string): ReadonlyArray<string> => ['next-page', `--url=${next}`, JSON_ANSWER];

// Microsoft takes only a few addresses in one question.
export const MAX_GROUPS_ASKED = 10;
const isMailOf = (address: string): string => `mail eq '${address.replaceAll("'", "''")}'`;
export const groupArguments = (addresses: ReadonlyArray<string>): ReadonlyArray<string> => [
  'list-groups',
  `--filter=${addresses.map((address) => isMailOf(address)).join(' or ')}`,
  '--select=id,mail',
  JSON_ANSWER,
];

const fieldsOf = (value: unknown): Readonly<Record<string, unknown>> => new Object(value) as Readonly<Record<string, unknown>>;
const textOf = (value: unknown): string => (typeof value === 'string' ? value : '');

// A room has its address in `emailAddress`, a group in `mail`.
export const readAddressPage = (text: string): AddressPage => {
  const answer = jsonFieldsOf(text);
  const list = fieldsOf(answer['data'])['value'];
  if (answer['ok'] !== true || !Array.isArray(list)) return { kind: 'failed' };
  const addresses = list
    .map((one) => fieldsOf(one))
    .map((one) => (textOf(one['emailAddress']) || textOf(one['mail'])).toLowerCase())
    .filter((address) => address !== '');
  return { kind: 'page', addresses, next: textOf(answer['nextLink']) || undefined };
};
