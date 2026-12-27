import type { Result } from './result.ts';
import { err, ok } from './result.ts';
import { jsonFieldsOf } from './utilities/json-fields.ts';

// `.marcel/words-asked.json`: the words that the owner was asked about, each with the day. At most one word on one day, and
// not the same word again for some time, also when the owner gave no answer.

export type AskedWords = Readonly<Record<string, string>>;
const VERSION = 1;

export const parseAsked = (text: string): Result<AskedWords, string> => {
  const { version, asked } = jsonFieldsOf(text);
  if (version !== VERSION || typeof asked !== 'object' || asked === null) return err('it is not a file of this version');
  return Object.values(asked).every((day) => typeof day === 'string') ? ok(asked as AskedWords) : err('a day is not a text');
};
export const renderAsked = (asked: AskedWords): string => `${JSON.stringify({ version: VERSION, asked }, undefined, 2)}\n`;
