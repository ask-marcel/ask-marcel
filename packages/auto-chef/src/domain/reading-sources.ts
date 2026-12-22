import type { ItemState, RecordedItem } from './reading-account.ts';
import type { ReadingItem } from './reading-items.ts';
import { isReadingKind } from './reading-kinds.ts';
import { jsonFieldsOf } from './utilities/json-fields.ts';

// What `reading` reads from the files of a run and of the state: the news rows of `changes.jsonl`, and the items that
// `reading` wrote before (`<run>/reading/items.jsonl`, `state/reading-unread.jsonl`).

export type NewsRow =
  | { readonly source: 'mail'; readonly key: string; readonly at: string; readonly from: string; readonly subject: string; readonly folder: string }
  | { readonly source: 'file'; readonly path: string; readonly at: string }
  | { readonly source: 'plugin'; readonly plugin: string; readonly path: string; readonly at: string };

type Fields = Readonly<Record<string, unknown>>;

const text = (fields: Fields, name: string): string => (typeof fields[name] === 'string' ? fields[name] : '');

const rowOf = (fields: Fields): NewsRow | undefined => {
  const at = text(fields, 'at');
  if (fields['source'] === 'mail' && fields['kind'] === 'new')
    return { source: 'mail', key: text(fields, 'key'), at, from: text(fields, 'from'), subject: text(fields, 'subject'), folder: text(fields, 'folder') };
  if (fields['source'] === 'file') return { source: 'file', path: text(fields, 'path'), at };
  if (fields['source'] === 'plugin') return { source: 'plugin', plugin: text(fields, 'plugin'), path: text(fields, 'path'), at };
  return undefined;
};

// The news of `changes.jsonl`: each new mail from another person, each changed note, each new plugin output. The
// owner's changes go to the learn loop, not to the readers.
export const newsRowsOf = (changes: string): ReadonlyArray<NewsRow> =>
  changes.split('\n').flatMap((line) => {
    const fields = jsonFieldsOf(line);
    return fields['group'] === 'news' ? (rowOf(fields) ?? []) : [];
  });

const STATES: ReadonlySet<unknown> = new Set(['to-read', 'skipped', 'resave', 'over-cap', 'lost-pruned']);
const strings = (value: unknown): ReadonlyArray<string> => (Array.isArray(value) ? value.map(String) : []);

const itemOf = (fields: Fields): ReadingItem | undefined => {
  const kind = text(fields, 'kind');
  if (text(fields, 'id') === '' || !isReadingKind(kind)) return undefined;
  return {
    id: text(fields, 'id'),
    kind,
    source: text(fields, 'source'),
    title: text(fields, 'title'),
    at: text(fields, 'at'),
    text: text(fields, 'text'),
    attachments: strings(fields['attachments']),
    marks: strings(fields['marks']),
    carried: typeof fields['carried'] === 'string' ? fields['carried'] : null,
    runs: typeof fields['runs'] === 'number' ? fields['runs'] : 0,
  };
};

// The items of a file of JSON lines. A line that is not an item is left out.
export const itemsOf = (lines: string): ReadonlyArray<ReadingItem> => lines.split('\n').flatMap((line) => itemOf(jsonFieldsOf(line)) ?? []);

export const recordedOf = (lines: string): ReadonlyArray<RecordedItem> =>
  lines.split('\n').flatMap((line) => {
    const fields = jsonFieldsOf(line);
    const item = itemOf(fields);
    return item === undefined || !STATES.has(fields['state'])
      ? []
      : { ...item, state: fields['state'] as ItemState, rule: typeof fields['rule'] === 'string' ? fields['rule'] : null };
  });

export const jsonLines = (rows: ReadonlyArray<unknown>): string => rows.map((row) => `${JSON.stringify(row)}\n`).join('');

// The hash snapshot of the notes, `state/notes-hash.jsonl`: one `{ path, hash }` line for each note.
export const hashesOf = (text: string): ReadonlyMap<string, string> =>
  new Map(
    text.split('\n').flatMap((line) => {
      const fields = jsonFieldsOf(line);
      return typeof fields['path'] === 'string' && typeof fields['hash'] === 'string' ? [[fields['path'], fields['hash']] as const] : [];
    })
  );

export const hashLines = (hashes: ReadonlyMap<string, string>): string =>
  jsonLines([...hashes].toSorted(([left], [right]) => left.localeCompare(right)).map(([path, hash]) => ({ path, hash })));
