import type { Cells } from './sure-table.ts';

// `memory/people.md`: the close colleagues of the owner and the people from outside, one row for each person.

export const PEOPLE_COLUMNS = ['Nr', 'Name', 'Addresses', 'Company', 'Role', 'Title', 'Manager', 'About', 'Source', 'Sure'] as const;

export const PEOPLE_HEAD = [
  '# People',
  '',
  'The close colleagues of the owner and the people from outside. At most 150 people and 24 KB. Ask Marcel keeps this file.',
  'You can change, add or delete a line: Ask Marcel never writes over your words, and a person that you delete does not come back.',
  'On a new line, leave Nr empty. Keep the names of the columns.',
].join('\n');

const same = (text: string): string => text.normalize('NFC').toLowerCase();

// The addresses of one person, in small letters. More than one: with `;` between them.
export const addressesIn = (cells: Cells): ReadonlyArray<string> =>
  (cells['Addresses'] ?? '')
    .split(/[;,\s]+/)
    .filter((address) => address.includes('@'))
    .map((address) => same(address));

// A person is known by each address. Only a person with no address is known by the name: two people can have one name.
export const peopleKeysOf = (cells: Cells): ReadonlyArray<string> => {
  const [addresses, name] = [addressesIn(cells), same(cells['Name'] ?? '')];
  if (addresses.length > 0) return addresses;
  return name === '' ? [] : [`name:${name}`];
};
