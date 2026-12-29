import { jsonFieldsOf } from './utilities/json-fields.ts';

// What the copy has or waits for: each source and part by its kind and id, and each site also by its address.
export type HeldPlaces = { readonly keys: ReadonlySet<string>; readonly addresses: ReadonlySet<string> };
export type HeldSource = { readonly kind: string; readonly keys: ReadonlyArray<string>; readonly addresses: ReadonlyArray<string> };

export const placeKey = (kind: string, id: string): string => `${kind}:${id}`;

const fieldsOf = (value: unknown): Readonly<Record<string, unknown>> => new Object(value) as Record<string, unknown>;
const listOf = (value: unknown): ReadonlyArray<unknown> => (Array.isArray(value) ? value : []);

const decoded = (text: string): string => {
  try {
    return decodeURIComponent(text);
  } catch {
    return text;
  }
};
// Two forms of one address are one: Microsoft writes some signs in two ways, and in small or in big letters.
export const sameAddress = (address: string): string =>
  decoded(address)
    .toLowerCase()
    .split('/')
    .filter((part) => part !== '')
    .join('/');

const PART_KINDS: Readonly<Partial<Record<string, string>>> = { site: 'library', team: 'channel' };
const partKey = (kind: string, id: string): string => placeKey(PART_KINDS[kind] ?? `part of ${kind}`, id);
const addressesOf = (kind: string, texts: ReadonlyArray<unknown>): ReadonlyArray<string> => (kind === 'site' ? texts.filter((text) => typeof text === 'string') : []);

// A source of the store, from its `.sync-state.json`.
export const heldSourceIn = (text: string): HeldSource | undefined => {
  const state = jsonFieldsOf(text);
  const { kind, id, webUrl } = fieldsOf(state['source']);
  if (typeof kind !== 'string') return undefined;
  const parts = Object.keys({ ...fieldsOf(state['drives']), ...fieldsOf(state['channels']) });
  return { kind, keys: [...(typeof id === 'string' ? [placeKey(kind, id)] : []), ...parts.map((part) => partKey(kind, part))], addresses: addressesOf(kind, [webUrl]) };
};

// What the owner chose and the copy waits for, from the list of the sync tool. A source of `asked` is known only by the words of the
// command: an id, or the address of a site.
export const chosenIn = (text: string): ReadonlyArray<HeldSource> => {
  const { sources, asked } = jsonFieldsOf(text);
  const known = listOf(sources).map((value) => {
    const { kind, id, webUrl, parts } = fieldsOf(value);
    const word = String(kind);
    return { kind: word, keys: [placeKey(word, String(id)), ...listOf(parts).map((part) => partKey(word, String(fieldsOf(part)['id'])))], addresses: addressesOf(word, [webUrl]) };
  });
  const named = listOf(asked).map((value) => {
    const { kind, ask } = fieldsOf(value);
    const [word, texts] = [String(kind), Object.values(fieldsOf(ask)).filter((text) => typeof text === 'string')];
    return { kind: word, keys: texts.map((text) => placeKey(word, text)), addresses: addressesOf(word, texts) };
  });
  return [...known, ...named];
};

export const heldPlacesOf = (sources: ReadonlyArray<HeldSource>): HeldPlaces => ({
  keys: new Set(sources.flatMap(({ keys }) => keys)),
  addresses: new Set(sources.flatMap(({ addresses }) => addresses.map((address) => sameAddress(address)))),
});
