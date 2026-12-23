import type { WholePlace } from './problem-file.ts';
import { jsonFieldsOf } from './utilities/json-fields.ts';

// `.marcel/no-access-whole.json`: each full chat or channel with no access that a run showed. ask-marcel-office-sync gives such a
// place again in each run, and the plan shows it one time. `firstSeen` and `lastSeen` are end times of a collect.
export type KnownWhole = WholePlace & { readonly firstSeen: string; readonly lastSeen: string };

// Retention: a place that ask-marcel-office-sync did not give for this many days goes (the owner got access). If it refuses again, it
// is fresh again.
export const WHOLE_KEEP_DAYS = 30;
const MS_IN_DAY = 86_400_000;

const keyOf = (place: WholePlace): string => JSON.stringify([place.sourceKind, place.source, place.place]);

const isText = (value: unknown): value is string => typeof value === 'string' && value !== '';
const isTime = (value: unknown): value is string => typeof value === 'string' && !Number.isNaN(Date.parse(value));

const knownOf = (value: unknown): KnownWhole | undefined => {
  const fields = (typeof value === 'object' && value !== null ? value : {}) as Readonly<Record<string, unknown>>;
  const { sourceKind, source, place, firstSeen, lastSeen } = fields;
  return isText(sourceKind) && isText(source) && isText(place) && isTime(firstSeen) && isTime(lastSeen) ? { sourceKind, source, place, firstSeen, lastSeen } : undefined;
};

// A file that cannot be read knows no place: each place is then fresh again, never hidden.
export const parseKnownWhole = (text: string): ReadonlyArray<KnownWhole> => {
  const places = jsonFieldsOf(text)['places'];
  return Array.isArray(places) ? places.flatMap((value: unknown) => knownOf(value) ?? []) : [];
};

export const knownWholeText = (known: ReadonlyArray<KnownWhole>): string => `${JSON.stringify({ places: known }, undefined, 2)}\n`;

// The places of this run (`seen`, at the end time `at` of its collect) against the known ones. A place is fresh when it
// is not known, or when it was first seen after the cursor: a second `changes` of the same run shows it again.
export const withSeen = (
  known: ReadonlyArray<KnownWhole>,
  seen: ReadonlyArray<WholePlace>,
  at: string,
  cursor: string | undefined,
  now: Date
): { readonly fresh: ReadonlyArray<WholePlace>; readonly known: ReadonlyArray<KnownWhole> } => {
  const byKey = new Map(known.map((place) => [keyOf(place), place]));
  const fresh = seen.filter((place) => {
    const before = byKey.get(keyOf(place));
    return before === undefined || cursor === undefined || Date.parse(before.firstSeen) > Date.parse(cursor);
  });
  for (const place of seen) byKey.set(keyOf(place), { ...place, firstSeen: byKey.get(keyOf(place))?.firstSeen ?? at, lastSeen: at });
  const limit = now.getTime() - WHOLE_KEEP_DAYS * MS_IN_DAY;
  return {
    fresh,
    known: byKey
      .values()
      .filter((place) => Date.parse(place.lastSeen) >= limit)
      .toArray(),
  };
};
