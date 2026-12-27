import type { Pair } from './people-changes.ts';
import type { Result } from './result.ts';
import { err, ok } from './result.ts';
import { jsonFieldsOf } from './utilities/json-fields.ts';

// `.marcel/people-apart.json`: the pairs of addresses of which the owner said "these are two persons".

const VERSION = 1;

const isPair = (value: unknown): value is Pair => Array.isArray(value) && value.length === 2 && value.every((one) => typeof one === 'string');

// A file that is not in order is no empty file: the "no" of the owner must not be lost.
export const parseApart = (text: string): Result<ReadonlyArray<Pair>, string> => {
  const { version, pairs } = jsonFieldsOf(text);
  if (version !== VERSION || !Array.isArray(pairs)) return err('it is not a file of this version');
  return pairs.every((pair) => isPair(pair)) ? ok(pairs) : err('a pair is not two addresses');
};
export const renderApart = (pairs: ReadonlyArray<Pair>): string => `${JSON.stringify({ version: VERSION, pairs }, undefined, 2)}\n`;
