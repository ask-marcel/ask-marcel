/*
 * The catalogue of plugins (`catalog/` of the repository): one folder for each plugin, with its text (`plugin.md`) and the
 * card of the website (`card.json`). `catalog/index.json` is the one list for the program and for the website, made by
 * `scripts/build-catalog.ts`. The check knows one form and the signs that it allows, and refuses all else: so a text shows
 * a reader all that it says. It cannot judge what a rule means: a person reads each text and each card before it lands.
 */
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import type { RulePlugin } from '../src/domain/plugin.ts';
import { parsePlugin, proofOf, RULE_STEPS } from '../src/domain/plugin.ts';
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

const MAX_LINE = 400;
// The name of the folder is the name of the plugin, and the user types it.
const PLUGIN_NAME = /^[a-z\d]+(?:-[a-z\d]+)*$/;

const TOP = /^---\nkind: rule\nsteps: ([a-z, ]+)\n---\n/;
const BODY = /^## Rules\n(?:- [^\n]+\n)+(?:\n## Map\n(?:\|[^\n]*\|\n)+)?$/;

const PROOF_LABEL = '- **Proof:** ';
const TABLE_LINE = /^\|(?::---\|)+$/gm;
const MEMORY_FILE = /`memory\/(?:decisions|follow-ups|glossary|key-dates|people|profile)\.md`/g;
// The places that the user, or the plan, fills in. One word more is one line here, and a person reads it.
const PLACES = [
  '<city>',
  '<condition, or "never">',
  '<customer>',
  '<date of Monday as YYYY-MM-DD>',
  '<mail address>',
  '<name>',
  '<number>',
  '<person>',
  '<their domain>',
  '<topic>',
  '"<"',
];

const NOT_ALLOWED = /[^\w .,:;?"'()[\]|<>\n-]|_/;
// A dot ends a sentence and a colon ends a word: inside a word, they make an address. "1:1" and "16:00" are no address.
const IN_A_WORD = /\.[^\s")]|(?<!\d):[^\s]|:[^\s\d]/;
const LINK = /\]\s*[([:]/;
const OFFICE_COMMANDS = readFileSync(path.join(import.meta.dir, 'office-commands.txt'), 'utf8')
  .split('\n')
  .flatMap((line) => line.split(' ').slice(1, 2))
  .filter((name) => name.includes('-'));
const PROGRAMS = ['ask-marcel', 'bash', 'bun', 'cmd', 'curl', 'git', 'node', 'npm', 'npx', 'powershell', 'python', 'pwsh', 'wget'];
const OWN_COMMANDS = ['context-file', 'plugins approve', 'store-prune', 'store-setup', 'write apply', 'write plan', 'write undo'];
const COMMANDS = [...PROGRAMS, ...OWN_COMMANDS, ...OFFICE_COMMANDS];
const hasCommand = (words: string): boolean => {
  const plain = ` ${words.toLowerCase().replaceAll(/[^a-z-]+/g, ' ')} `;
  return words.includes('--') || COMMANDS.some((name) => plain.includes(` ${name} `) || plain.includes(` ${name}-`));
};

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

const withoutPlaces = (text: string): string => PLACES.reduce((left, place) => left.replaceAll(place, ''), text);

// The rules with no Proof label and no memory file, and the map with no line under its head: what stays holds only plain words.
const wordsOf = (body: string): string => {
  const [rules = '', map = ''] = body.split('\n## Map\n', 2);
  const quoted = rules.replaceAll(/"[^"\n]*"/g, (words) => withoutPlaces(words));
  const words = quoted.replace('## Rules', '').replace(PROOF_LABEL, '- ').replaceAll(MEMORY_FILE, '');
  return `${words}\n${withoutPlaces(map).replaceAll(TABLE_LINE, '')}`;
};

type Check = readonly [isWrong: boolean, problem: string];
const found = (checks: ReadonlyArray<Check>): ReadonlyArray<string> => checks.flatMap(([isWrong, problem]) => (isWrong ? problem : []));

const signChecks = (words: string): ReadonlyArray<Check> => [
  [NOT_ALLOWED.test(words), 'a sign that is not allowed'],
  [IN_A_WORD.test(words), 'an address, or a dot or a colon inside a word'],
  [LINK.test(words), 'a link'],
  [hasCommand(words), 'a word of a command'],
];

const textProblems = (text: string): ReadonlyArray<string> => {
  const [top = '', steps = ''] = TOP.exec(text) ?? [];
  // Known steps, each one time, in the order of the run.
  const known = RULE_STEPS.filter((step) => steps.split(', ').includes(step)).join(', ');
  if (top === '' || steps !== known) return ['the top is not exactly "kind: rule" and "steps:" with known steps, in the order of the run'];
  const body = text.slice(top.length);
  if (!BODY.test(body)) return ['only "## Rules" with lines that start with "- ", then one "## Map" with a table, can be in the text'];
  const words = wordsOf(body);
  return found([
    [proofOf(body) === null, 'no Proof line'],
    [Buffer.byteLength(text) > MAX_BYTES, `over ${MAX_BYTES} bytes`],
    [body.split('\n').some((line) => line.length > MAX_LINE), `a line over ${MAX_LINE} letters`],
    [body.includes('  '), 'two spaces in a row'],
    ...signChecks(words),
    [/[<>]/.test(words), 'a "<" that is not a known open place in quotes or in ## Map'],
  ]);
};

const wordProblems = (card: Readonly<Record<string, unknown>>): ReadonlyArray<string> =>
  WORDS.flatMap((field) => {
    const value = card[field];
    if (typeof value !== 'string' || value.trim() === '') return `${field} of the card is empty`;
    const checks: ReadonlyArray<Check> = [[/[<>[\]|\n]| {2}/.test(value), 'a sign that is not allowed'], ...signChecks(value)];
    return [
      ...(value.length > MAX_LETTERS ? [`${field} of the card is over ${MAX_LETTERS} letters`] : []),
      ...found(checks).map((problem) => `${field} of the card has ${problem}`),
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

// "status-mail" and "mail-status" are as near as two names with one other letter.
const inOrder = (name: string): string =>
  name
    .split('-')
    .toSorted((one, other) => one.localeCompare(other, 'en'))
    .join('-');
const areNear = (one: string, other: string): boolean => distanceOf(one, other) < NAME_DISTANCE || distanceOf(inOrder(one), inOrder(other)) < NAME_DISTANCE;
const titleOf = (card: string): string => String(fieldsOf(card)['title']).toLowerCase().replaceAll(' ', '-');

const problemsBeside = ({ name, card }: CatalogFolder, before: ReadonlyArray<CatalogFolder>): ReadonlyArray<string> => [
  ...before.filter((other) => areNear(name, other.name)).map((other) => `the name is too close to ${other.name}`),
  ...before.filter((other) => areNear(titleOf(card), titleOf(other.card))).map((other) => `the title is too close to the one of ${other.name}`),
];

const promiseProblems = (text: string, card: string): ReadonlyArray<string> =>
  /^steps: .*\bwrite\b/m.test(text) && /only the plan/i.test(card) ? ['the card says "only the plan", and the plugin has the step write'] : [];

// Each problem in words, with the name of its plugin. None: the catalogue can go out.
export const catalogProblems = (catalog: Catalog): ReadonlyArray<string> =>
  catalog.folders.flatMap((folder, at) => {
    const { name, files, text, card } = folder;
    return [
      ...(PLUGIN_NAME.test(name) ? [] : ['the folder name can have only small letters from a to z, digits, and one "-" between two words']),
      ...(files.join(' and ') === FILES ? [] : [`the folder has more or less than ${FILES}`]),
      ...textProblems(text),
      ...cardProblems(card, categoriesOf(catalog)),
      ...promiseProblems(text, card),
      ...problemsBeside(folder, catalog.folders.slice(0, at)),
    ].map((problem) => `${name}: ${problem}`);
  });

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
