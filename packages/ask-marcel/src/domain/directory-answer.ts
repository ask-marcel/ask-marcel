import type { Cells } from './sure-table.ts';
import { jsonFieldsOf } from './utilities/json-fields.ts';
import { plainText } from './utilities/plain-text.ts';

// What `ask-marcel-office-read` answers on a person of the company.

export type DirectoryPerson = { readonly id: string; readonly address: string; readonly cells: Cells };
export type DirectoryAnswer =
  | { readonly kind: 'people'; readonly people: ReadonlyArray<DirectoryPerson> }
  // Microsoft 365 knows no such person: a group address, a mailing list, or a person who left.
  | { readonly kind: 'nobody' }
  | { readonly kind: 'failed'; readonly code: string; readonly message: string };

const FIELDS = 'id,displayName,mail,userPrincipalName,jobTitle,department';
const LONGEST = 80;
const JSON_ANSWER = '--output=json';

export const personArguments = (address: string): ReadonlyArray<string> => [
  'get-user',
  `--user-id=${address}`,
  `--select=${FIELDS}`,
  '--expand=manager($select=id,displayName)',
  JSON_ANSWER,
];
export const OWNER_ARGUMENTS: ReadonlyArray<string> = ['get-current-user', '--select=id,displayName', JSON_ANSWER];
export const MANAGER_ARGUMENTS: ReadonlyArray<string> = ['get-my-manager', `--select=${FIELDS}`, JSON_ANSWER];
export const REPORTS_ARGUMENTS: ReadonlyArray<string> = ['list-my-direct-reports', `--select=${FIELDS}`, JSON_ANSWER];

type Fields = Readonly<Record<string, unknown>>;
const fieldsOf = (value: unknown): Fields => new Object(value) as Fields;
const textOf = (value: unknown): string => (typeof value === 'string' ? value : '');

const personOf = (value: unknown): ReadonlyArray<DirectoryPerson> => {
  const fields = fieldsOf(value);
  const [id, name, mail, signIn, title, department] = ['id', 'displayName', 'mail', 'userPrincipalName', 'jobTitle', 'department'].map((field) => textOf(fields[field]));
  if (id === '') return [];
  const role = [title, department].filter((part) => part !== '').join(', ');
  const manager = textOf(fieldsOf(fields['manager'])['displayName']);
  // With no name in the answer, the name of the list stays.
  const known = plainText(name, LONGEST);
  const cells = { ...(known !== '' && { Name: known }), Title: plainText(role, LONGEST), Manager: plainText(manager, LONGEST), Source: 'Microsoft 365' };
  return [{ id, address: (mail || signIn).toLowerCase(), cells }];
};

export const readDirectoryAnswer = (text: string): DirectoryAnswer => {
  const answer = jsonFieldsOf(text);
  if (answer['ok'] === true) {
    const data = fieldsOf(answer['data']);
    const list = Array.isArray(data['value']) ? data['value'] : [data];
    return { kind: 'people', people: list.flatMap((one) => personOf(one)) };
  }
  const code = textOf(answer['errorCode']);
  if (code === 'Request_ResourceNotFound') return { kind: 'nobody' };
  return { kind: 'failed', code, message: textOf(answer['error']) || 'no answer that can be read' };
};
