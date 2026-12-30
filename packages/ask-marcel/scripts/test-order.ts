// The order of the tests for the faults of a file: those that stand closest to it, by what imports what, come first.
// scripts/run-fault.ts runs them in this order and stops at the first test that fails, which takes most faults
// a second and not ten. Every test of the core is in the order one time, so the result is the one of the whole suite.

import path from 'node:path';

// Every file of `src`, by its path.
export type Sources = ReadonlyMap<string, string>;

const IMPORT = /from '(\.[^']+)'/g;
const CORE_TEST = /^src\/(?:domain|use-cases)\/.*\.test\.ts$/;

const sorted = (files: ReadonlyArray<string>): ReadonlyArray<string> => files.toSorted((a, b) => a.localeCompare(b));

const importersIn = (sources: Sources): ReadonlyMap<string, ReadonlyArray<string>> => {
  const pairs = [...sources].flatMap(([file, text]) => Array.from(text.matchAll(IMPORT), ([, to = '']) => ({ to: path.posix.join(path.posix.dirname(file), to), file })));
  return new Map([...Map.groupBy(pairs, ({ to }) => to)].map(([to, from]) => [to, from.map(({ file }) => file)]));
};

// Those that import it, then those that import these, and so on, each file one time.
const byDistance = (importers: ReadonlyMap<string, ReadonlyArray<string>>, ring: ReadonlyArray<string>, seen: ReadonlySet<string>): ReadonlyArray<string> => {
  const next = sorted([...new Set(ring.flatMap((file) => importers.get(file) ?? []))].filter((file) => !seen.has(file)));
  return next.length === 0 ? [] : [...next, ...byDistance(importers, next, new Set([...seen, ...next]))];
};

export const testsFor = (files: ReadonlyArray<string>, sources: Sources): ReadonlyMap<string, ReadonlyArray<string>> => {
  const importers = importersIn(sources);
  const all = sorted(sources.keys().toArray());
  const orderFor = (file: string): ReadonlyArray<string> => [...new Set([...byDistance(importers, [file], new Set([file])), ...all])].filter((one) => CORE_TEST.test(one));
  return new Map(files.map((file) => [file, orderFor(file)]));
};
