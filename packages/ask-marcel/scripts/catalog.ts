/*
 * The catalogue of plugins (`catalog/` of the repository): one folder for each plugin, with its text (`plugin.md`) and the
 * card of the website (`card.json`). `catalog/index.json` is the one list for the program and for the website, made by
 * `scripts/build-catalog.ts`. The check refuses what a reader of the text would not see, and what could start a program or
 * name an address. A check cannot judge the meaning of a rule: a person reads each text before it lands.
 */
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import type { RulePlugin } from '../src/domain/plugin.ts';
import { parsePlugin, proofOf } from '../src/domain/plugin.ts';
import { sectionOf } from '../src/domain/research.ts';

export type CatalogFolder = { readonly name: string; readonly files: ReadonlyArray<string>; readonly text: string; readonly card: string };
// `categories`: the text of `categories.json`, in the order of the page.
export type Catalog = { readonly categories: string; readonly folders: ReadonlyArray<CatalogFolder> };

type Category = { readonly id: string; readonly title: string };
const WORDS = ['title', 'gets', 'reads', 'changes', 'before', 'after'] as const;

const CARD_FIELDS = ['category', 'place', ...WORDS];
const FILES = 'card.json and plugin.md';
const MAX_BYTES = 2048;
const MAX_LETTERS = 100;
// Fewer changed letters than this between two names, and a person takes one for the other.
const NAME_DISTANCE = 3;

const NOT_PLAIN = /[^\n\u{20}-\u{7E}]/u;
const ADDRESS = /@|:\/\/|\bwww\.|\b[\w-]+\.(?:com|net|org|io|eu|dev|app|info|biz|ru|cn)\b/i;
const MEMORY_FILE = /^memory\/[a-z-]+\.md$/;

const readText = (file: string): string => {
  try {
    return readFileSync(file, 'utf8');
  } catch {
    return '';
  }
};

export const readCatalog = (root: string): Catalog => ({
  categories: readText(path.join(root, 'categories.json')),
  folders: readdirSync(root, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map(({ name }) => name)
    .toSorted((one, other) => one.localeCompare(other, 'en'))
    .map((name) => {
      const folder = path.join(root, name);
      const files = readdirSync(folder).toSorted((one, other) => one.localeCompare(other, 'en'));
      return { name, files, text: readText(path.join(folder, 'plugin.md')), card: readText(path.join(folder, 'card.json')) };
    }),
});

const jsonOf = (text: string): unknown => {
  try {
    return JSON.parse(text) as unknown;
  } catch {
    return undefined;
  }
};
const fieldsOf = (text: string): Readonly<Record<string, unknown>> => new Object(jsonOf(text)) as Readonly<Record<string, unknown>>;
const categoriesOf = (catalog: Catalog): ReadonlyArray<Category> => jsonOf(catalog.categories) as ReadonlyArray<Category>;

const topLines = (text: string): ReadonlyArray<string> => text.split('\n---\n', 1)[0]?.split('\n').slice(1) ?? [];
// The part in which each "<...>" is a place that the user fills in: `## Map`, and words in quotes.
const withoutOpenPlaces = (text: string): string => text.replace(sectionOf(text, '## Map') ?? '', '').replaceAll(/"[^"\n]*"/g, '');

const textProblems = (name: string, text: string): ReadonlyArray<string> => {
  const plugin = parsePlugin(`${name}.md`, text);
  if (!plugin.ok) return [plugin.error.message];
  const code = Array.from(text.matchAll(/`([^`]*)`/g), (match) => match[1] ?? '');
  const checks: ReadonlyArray<readonly [boolean, string]> = [
    [plugin.value.kind !== 'rule', 'only a rule plugin can be in the catalogue'],
    [topLines(text).some((line) => !/^(?:kind|steps): /.test(line)), 'only kind and steps can be at the top'],
    [proofOf(plugin.value.rules) === null, 'no Proof line'],
    [Buffer.byteLength(text) > MAX_BYTES, `over ${MAX_BYTES} bytes`],
    [NOT_PLAIN.test(text), 'a letter that is not plain (ASCII)'],
    [!/[^\n]\n$/.test(text), 'the text needs one line end at its end'],
    [ADDRESS.test(text), 'an address of a mail or of a website'],
    [code.some((one) => !MEMORY_FILE.test(one)), 'a command or a path that is not a memory file'],
    [text.includes('<!'), 'a hidden note'],
    [withoutOpenPlaces(text).includes('<'), 'an open place "<...>" that is not in quotes or in ## Map'],
  ];
  return checks.flatMap(([isWrong, problem]) => (isWrong ? problem : []));
};

const wordProblems = (card: Readonly<Record<string, unknown>>): ReadonlyArray<string> =>
  WORDS.flatMap((field) => {
    const value = card[field];
    if (typeof value !== 'string' || value.trim() === '') return `${field} of the card is empty`;
    return [
      ...(value.length > MAX_LETTERS ? [`${field} of the card is over ${MAX_LETTERS} letters`] : []),
      ...(NOT_PLAIN.test(value) ? [`${field} of the card has a letter that is not plain (ASCII)`] : []),
      ...(ADDRESS.test(value) ? [`${field} of the card has an address`] : []),
    ];
  });

const cardProblems = (text: string, categories: ReadonlyArray<Category>): ReadonlyArray<string> => {
  const card = fieldsOf(text);
  const names = Object.keys(card);
  if (names.length !== CARD_FIELDS.length || CARD_FIELDS.some((field) => !names.includes(field))) return [`the card needs exactly ${CARD_FIELDS.join(', ')}`];
  const { category, place } = card;
  return [
    ...wordProblems(card),
    ...(categories.some(({ id }) => id === category) ? [] : [`the category ${String(category)} is not in categories.json`]),
    ...(Number.isSafeInteger(place) && Number(place) >= 1 ? [] : ['place of the card is not a whole number from 1']),
  ];
};

// How many letters change, come or go from one name to the other.
const distanceOf = (one: string, other: string): number => {
  const last = [...one].reduce<ReadonlyArray<number>>(
    (row, letter, line) =>
      [...other].reduce<ReadonlyArray<number>>(
        (next, wanted, at) => [...next, Math.min((next[at] ?? 0) + 1, (row[at + 1] ?? 0) + 1, (row[at] ?? 0) + (letter === wanted ? 0 : 1))],
        [line + 1]
      ),
    Array.from({ length: other.length + 1 }, (_none, at) => at)
  );
  return last.at(-1) ?? 0;
};

const nameProblems = (name: string, before: ReadonlyArray<CatalogFolder>): ReadonlyArray<string> =>
  before.filter((other) => distanceOf(name, other.name) < NAME_DISTANCE).map((other) => `the name is too close to ${other.name}`);

// Each problem in words, with the name of its plugin. None: the catalogue can go out.
export const catalogProblems = (catalog: Catalog): ReadonlyArray<string> =>
  catalog.folders.flatMap(({ name, files, text, card }, at) =>
    [
      ...(files.join(' and ') === FILES ? [] : [`the folder has more or less than ${FILES}`]),
      ...textProblems(name, text),
      ...cardProblems(card, categoriesOf(catalog)),
      ...nameProblems(name, catalog.folders.slice(0, at)),
    ].map((problem) => `${name}: ${problem}`)
  );

const entryOf = ({ name, text, card }: CatalogFolder): Readonly<Record<string, unknown>> => {
  const fields = fieldsOf(card);
  const { kind, steps, rules } = (parsePlugin(`${name}.md`, text) as { readonly value: RulePlugin }).value;
  return {
    name,
    category: fields['category'],
    ...Object.fromEntries(WORDS.map((field) => [field, fields[field]])),
    say: `Ask Marcel, add the plugin ${name}`,
    kind,
    steps,
    // The user fills in `## Map` before the yes.
    hasTable: sectionOf(rules, '## Map') !== undefined,
    sha256: new Bun.CryptoHasher('sha256').update(text).digest('hex'),
    text,
  };
};

// The text of `index.json`, for a catalogue with no problem. A category with no plugin is left out.
export const indexText = (catalog: Catalog): string => {
  const placed = catalog.folders.map((folder) => ({ folder, place: Number(fieldsOf(folder.card)['place']), category: fieldsOf(folder.card)['category'] }));
  const categories = categoriesOf(catalog).filter(({ id }) => placed.some(({ category }) => category === id));
  const plugins = categories.flatMap(({ id }) =>
    placed
      .filter(({ category }) => category === id)
      .toSorted((one, other) => one.place - other.place || one.folder.name.localeCompare(other.folder.name, 'en'))
      .map(({ folder }) => entryOf(folder))
  );
  return `${JSON.stringify({ format: 1, categories, plugins }, undefined, 2)}\n`;
};
