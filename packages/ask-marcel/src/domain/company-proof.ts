import { domainOf } from './people-list.ts';

// Is a company sure? Only when the mail of the person names it, and the domain of their address says the same.

// Everybody can have an address there: it says nothing about a company.
const FREE_DOMAINS = new Set([
  'gmail',
  'googlemail',
  'outlook',
  'hotmail',
  'live',
  'msn',
  'yahoo',
  'icloud',
  'me',
  'mac',
  'gmx',
  'web',
  'aol',
  'proton',
  'protonmail',
  'mail',
  'zoho',
  'yandex',
  'qq',
  '163',
  '126',
  'orange',
  'free',
  'wanadoo',
  'laposte',
]);
// The second level of an ending such as `co.uk`: the name of the company stands before it.
const SECOND_LEVEL = new Set(['co', 'com', 'org', 'net', 'gov', 'ac', 'edu']);

export const wordsOf = (text: string): ReadonlyArray<string> =>
  text
    .normalize('NFKD')
    .replaceAll(/\p{M}/gu, '')
    .toLowerCase()
    .split(/[^\p{L}\p{N}]+/u)
    .filter((word) => word !== '');

// The one name in the domain that its holder registered. What stands before it, each holder can choose: it proves nothing.
const registeredName = (address: string): string => {
  const labels = domainOf(address).split('.').slice(0, -1);
  return labels.findLast((label, at) => at === 0 || !SECOND_LEVEL.has(label)) ?? '';
};

// `northwind-traders.example` is Northwind Traders Ltd: the name is the first word of the company, or the first words.
const isInDomain = (company: ReadonlyArray<string>, address: string): boolean => {
  const name = registeredName(address);
  if (FREE_DOMAINS.has(name)) return false;
  const letters = wordsOf(name).join('');
  return company.some((_word, at) => company.slice(0, at + 1).join('') === letters);
};

export type CompanyProof = 'sure' | 'guess' | 'none';

export const companyProof = (name: string, address: string, mail: string): CompanyProof => {
  const company = wordsOf(name);
  if (company.length === 0) return 'none';
  const isNamed = ` ${wordsOf(mail).join(' ')} `.includes(` ${company.join(' ')} `);
  const signs = Number(isInDomain(company, address)) + Number(isNamed);
  if (signs === 0) return 'none';
  return signs === 2 ? 'sure' : 'guess';
};
