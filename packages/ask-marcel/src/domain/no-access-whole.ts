import type { WholePlace } from './problem-file.ts';
import { oneLine } from './synced-source.ts';
import { jsonFieldsOf } from './utilities/json-fields.ts';

// `.marcel/no-access-whole.json`: each full chat or channel with no access that a run showed. ask-marcel-office-sync gives such a
// place again in each run, and `no-access-untold.json` says which ones no plan named yet. `firstSeen` and `lastSeen` are end times of a collect.
export type KnownWhole = WholePlace & { readonly firstSeen: string; readonly lastSeen: string };

// Retention: a place that ask-marcel-office-sync did not give for this many days goes (the owner got access). If it refuses again, it
// is fresh again.
export const WHOLE_KEEP_DAYS = 30;
const MS_IN_DAY = 86_400_000;

const keyOf = (place: WholePlace): string => JSON.stringify([place.sourceKind, place.source, place.place]);

const isText = (value: unknown): value is string => typeof value === 'string' && value !== '';
const isTime = (value: unknown): value is string => typeof value === 'string' && !Number.isNaN(Date.parse(value));

const fieldsOf = (value: unknown): Readonly<Record<string, unknown>> => new Object(value) as Readonly<Record<string, unknown>>;
const placeOf = (value: unknown): WholePlace | undefined => {
  const { sourceKind, source, place } = fieldsOf(value);
  return isText(sourceKind) && isText(source) && isText(place) ? { sourceKind, source, place } : undefined;
};
const knownOf = (value: unknown): KnownWhole | undefined => {
  const place = placeOf(value);
  const { firstSeen, lastSeen } = fieldsOf(value);
  return place !== undefined && isTime(firstSeen) && isTime(lastSeen) ? { ...place, firstSeen, lastSeen } : undefined;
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

// `.marcel/no-access-untold.json`: the places that no plan named yet. A run can close with no plan, or fail before it, and
// then the next one names them. No file, or a damaged one, has none.
export const parsePlaces = (list: unknown): ReadonlyArray<WholePlace> => (Array.isArray(list) ? list.flatMap((value: unknown) => placeOf(value) ?? []) : []);
export const parseUntold = (text: string): ReadonlyArray<WholePlace> => parsePlaces(jsonFieldsOf(text)['places']);

export const untoldText = (places: ReadonlyArray<WholePlace>): string => `${JSON.stringify({ places }, undefined, 2)}\n`;

const without = (places: ReadonlyArray<WholePlace>, others: ReadonlyArray<WholePlace>): ReadonlyArray<WholePlace> => {
  const keys = new Set(others.map((place) => keyOf(place)));
  return places.filter((place) => !keys.has(keyOf(place)));
};

// `seen`: the places of this run, and `untold` the ones of the runs before. A place that no plan named is fresh again when
// the store still gives it. One that the store does not give now waits, as long as it is known.
export const withUntold = (
  { fresh, known }: { readonly fresh: ReadonlyArray<WholePlace>; readonly known: ReadonlyArray<KnownWhole> },
  seen: ReadonlyArray<WholePlace>,
  untold: ReadonlyArray<WholePlace>
): { readonly fresh: ReadonlyArray<WholePlace>; readonly untold: ReadonlyArray<WholePlace> } => {
  const all = without(seen, without(seen, [...fresh, ...untold]));
  const waiting = without(untold, all);
  return { fresh: all, untold: [...without(waiting, without(waiting, known)), ...all] };
};

export const withoutTold = without;

const DIGEST_LINES = 30;

// The section of the digest, after its title: a run with nothing else new makes the plan for it.
export const withNoAccess = (digest: string, places: ReadonlyArray<WholePlace>): string => {
  if (places.length === 0) return digest;
  const lines = places.slice(0, DIGEST_LINES).map(({ source, place }) => `- ${oneLine(source)}: ${oneLine(place)}`);
  const more = places.length > DIGEST_LINES ? [`- And ${places.length - DIGEST_LINES} more.`] : [];
  const [title = '', ...rest] = digest.split('\n');
  const head = ['## Tell the owner: new chats and channels that refuse the owner', '', ...lines, ...more, '', 'Do not stop this run as one with nothing new: make the plan.'];
  return [title, '', ...head, '', ...rest.slice(1)].join('\n');
};
