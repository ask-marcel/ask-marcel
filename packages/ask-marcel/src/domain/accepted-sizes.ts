import type { OverLimit, SizeUnit } from './memory-limits.ts';
import { bytesOf } from './memory-limits.ts';
import type { Result } from './result.ts';
import { err, ok } from './result.ts';
import { jsonFieldsOf } from './utilities/json-fields.ts';

// The owner's yes to the size of a file over its limit: `check` names the file again only when it grew clearly after that.
export type AcceptedSize = { readonly file: string; readonly unit: SizeUnit; readonly size: number; readonly at: string };

// A quarter more than at the yes. Less than that comes back within days for a file that grows a little in each run.
const GROWTH = 1.25;
// Over this, an agent can get only the first part of the file from its reader, and does not see that a rule is missing. So
// no yes counts for such a file. The total of the plugins is many files: it has no such end.
const MOST_KB = 48;
const BYTES_IN_KB = 1024;
const TOTAL = 'plugins';

export const isOneFile = (name: string): boolean => name !== TOTAL;
export const isTooLarge = (text: string): boolean => bytesOf(text) > MOST_KB * BYTES_IN_KB;

// The files of the list that no yes covers. `large`: the names of the files that are too large for a yes, whatever unit their limit has.
export const notAccepted = (over: ReadonlyArray<OverLimit>, accepted: ReadonlyArray<AcceptedSize>, large: ReadonlySet<string>): ReadonlyArray<OverLimit> =>
  over.filter((one) => large.has(one.file) || accepted.every(({ file, unit, size }) => file !== one.file || unit !== one.unit || one.size > size * GROWTH));

// The list after the yes to these files. One name with no reason for a yes refuses all of them.
export const acceptSizes = (
  names: ReadonlyArray<string>,
  over: ReadonlyArray<OverLimit>,
  before: ReadonlyArray<AcceptedSize>,
  { large, at }: { readonly large: ReadonlySet<string>; readonly at: string }
): Result<ReadonlyArray<AcceptedSize>, string> => {
  const unknown = names.filter((name) => over.every(({ file }) => file !== name));
  if (unknown.length > 0) return err(`not over a limit: ${unknown.join(', ')}. Over a limit: ${[...new Set(over.map(({ file }) => file))].join(', ') || 'no file'}`);
  const chosen = over.filter(({ file }) => names.includes(file));
  const tooLarge = names.filter((name) => large.has(name));
  if (tooLarge.length > 0) return err(`larger than ${MOST_KB} KB: ${tooLarge.join(', ')}. An agent can miss the end of such a file, so make it smaller`);
  return ok([...before.filter(({ file }) => !names.includes(file)), ...chosen.map(({ file, unit, size }) => ({ file, unit, size, at }))]);
};

const isAccepted = (value: unknown): value is AcceptedSize => {
  const { file, unit, size, at } = new Object(value) as Readonly<Record<string, unknown>>;
  return typeof file === 'string' && typeof unit === 'string' && typeof size === 'number' && typeof at === 'string';
};

// A file that cannot be read holds no yes: `check` names each file over its limit again.
export const parseAccepted = (text: string): ReadonlyArray<AcceptedSize> => {
  const { files } = jsonFieldsOf(text);
  return Array.isArray(files) ? files.filter((one) => isAccepted(one)) : [];
};

export const acceptedText = (files: ReadonlyArray<AcceptedSize>): string =>
  `${JSON.stringify({ version: 1, files: files.toSorted((one, other) => one.file.localeCompare(other.file)) }, undefined, 2)}\n`;
