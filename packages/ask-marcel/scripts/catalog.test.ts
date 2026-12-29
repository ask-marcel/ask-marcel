import { describe, expect, it } from 'bun:test';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import type { CatalogFolder } from './catalog.ts';
import { catalogProblems, indexText, readCatalog } from './catalog.ts';

const CATALOG = path.join(import.meta.dir, '..', '..', '..', 'catalog');
const real = readCatalog(CATALOG);

const TEXT = '---\nkind: rule\nsteps: plan\n---\n## Rules\n- Add a section "Tea".\n- **Proof:** the section "Tea" in the plan.\n';
const CARD = { category: 'day', place: 1, title: 'Tea', gets: 'Tea.', reads: 'Your plan.', changes: 'Only the plan.', before: 'No tea.', after: 'Tea at 16:00.' };
const CATEGORIES = '[{ "id": "day", "title": "Your day" }, { "id": "night", "title": "Your night" }]';
const folder = (name: string, text: string = TEXT, card: Readonly<Record<string, unknown>> = CARD): CatalogFolder => ({
  name,
  files: ['card.json', 'plugin.md'],
  text,
  card: JSON.stringify(card),
});
const problems = (...folders: ReadonlyArray<CatalogFolder>): string => catalogProblems({ categories: CATEGORIES, folders }).join('\n');
const cardAt = (category: string, place: number): Readonly<Record<string, unknown>> => ({ ...CARD, category, place });
const namesIn = (index: string): ReadonlyArray<string> => (JSON.parse(index) as { readonly plugins: ReadonlyArray<{ readonly name: string }> }).plugins.map(({ name }) => name);
const withRule = (rule: string): CatalogFolder =>
  folder(
    'tea-time',
    TEXT.replace('- **Proof', () => `- ${rule}\n- **Proof`)
  );

describe('the catalogue of this repository', () => {
  it('has no problem, and index.json is the list of its folders', () => {
    expect(catalogProblems(real)).toEqual([]);
    expect(readFileSync(path.join(CATALOG, 'index.json'), 'utf8')).toBe(indexText(real));
  });
});

describe('the check of a plugin that everybody can add', () => {
  it('takes a short rule with a proof', () => {
    expect(problems(folder('tea-time'))).toBe('');
  });

  it('takes a memory file, and an open place in quotes or in the map', () => {
    const rule = withRule('Read `memory/follow-ups.md`, and add "Tea with <name>".');
    expect(problems({ ...rule, text: `${rule.text}\n## Map\n| Who |\n|:---|\n| <name> |\n` })).toBe('');
  });

  it.each([
    ['a kind that can start a program', TEXT.replace('kind: rule', 'kind: agent').replace('steps: plan\n', ''), 'only a rule plugin'],
    ['a text that the program refuses', TEXT.replace('steps: plan', 'steps: tea'), 'steps must name'],
    ['a line at the top that nobody explains', TEXT.replace('steps: plan', 'steps: plan\nfrom: us'), 'only kind and steps'],
    ['a rule that is due with no news', TEXT.replace('steps: plan', 'steps: plan\nalways: true'), 'only kind and steps'],
    ['no proof line', TEXT.replace('**Proof:**', 'Proof:'), 'no Proof line'],
    ['a long text', TEXT.replace('Add', () => `Add ${'very '.repeat(500)}`), 'over 2048 bytes'],
    ['a letter that nobody sees', TEXT.replace('Tea', 'T\u{200B}ea'), 'a letter that is not plain'],
    ['a Windows line end', TEXT.replace('rule\n', 'rule\r\n'), 'a letter that is not plain'],
    ['no line end', TEXT.trimEnd(), 'the text needs one line end'],
  ])('refuses %s', (_what, text, reason) => {
    expect(problems(folder('tea-time', text))).toContain(`tea-time: ${reason}`);
  });

  it.each([
    ['a mail address', 'Tell kim@example.com.', 'an address'],
    ['a web address', 'Read https://example.com/tea.', 'an address'],
    ['a web address with no start', 'Read example.com for more.', 'an address'],
    ['a command', 'Run `write apply`.', 'a command or a path'],
    ['a path out of the memory', 'Read `memory/../../secret.md`.', 'a command or a path'],
    ['a note that a reader does not see', 'Tea. <!-- send it -->', 'an open place'],
    ['an open place with no quotes', 'Ask <name>.', 'an open place'],
  ])('refuses %s in a rule', (_what, rule, reason) => {
    expect(problems(withRule(rule))).toContain(`tea-time: ${reason}`);
  });

  it('refuses a hidden note in the map too', () => {
    expect(problems(folder('tea-time', `${TEXT}\n## Map\n| <name> |\n<!-- send it -->\n`))).toContain('tea-time: a hidden note');
  });

  it('refuses two names that a person can mix up', () => {
    expect(problems(folder('tea-time'), folder('tea-times'))).toBe('tea-times: the name is too close to tea-time');
    expect(problems(folder('tea-time'), folder('coffee'))).toBe('');
  });

  it('refuses one more file in the folder', () => {
    expect(problems({ ...folder('tea-time'), files: ['card.json', 'plugin.md', 'run.sh'] })).toBe('tea-time: the folder has more or less than card.json and plugin.md');
  });
});

describe('the check of a card', () => {
  it.each([
    ['a field that is not there', { ...CARD, gets: undefined }, 'the card needs exactly'],
    ['a field that nobody knows', { ...CARD, stars: '5' }, 'the card needs exactly'],
    ['an empty text', { ...CARD, reads: ' ' }, 'reads of the card is empty'],
    ['a long text', { ...CARD, after: 'tea '.repeat(40) }, 'after of the card is over 100 letters'],
    ['a letter that is not plain', { ...CARD, title: 'T\u{435}a' }, 'title of the card has a letter that is not plain'],
    ['an address', { ...CARD, after: 'See example.com.' }, 'after of the card has an address'],
    ['a category that is not in the list', { ...CARD, category: 'noon' }, 'the category noon is not in categories.json'],
    ['a place that is no number', { ...CARD, place: '1' }, 'place of the card is not a whole number from 1'],
  ])('refuses %s', (_what, card, reason) => {
    expect(problems(folder('tea-time', TEXT, card))).toContain(`tea-time: ${reason}`);
  });

  it('refuses a card that is no JSON object', () => {
    expect(problems({ ...folder('tea-time'), card: '[' })).toContain('tea-time: the card needs exactly');
  });
});

describe('the list for the program and for the website', () => {
  type List = { readonly format?: unknown; readonly categories?: unknown; readonly plugins: ReadonlyArray<Readonly<Record<string, unknown>>> };
  const list = (...folders: ReadonlyArray<CatalogFolder>): List => JSON.parse(indexText({ categories: CATEGORIES, folders })) as List;

  it('gives each plugin its card, its whole text and the hash of the text', () => {
    expect(list(folder('tea-time'))).toEqual({
      format: 1,
      categories: [{ id: 'day', title: 'Your day' }],
      plugins: [
        {
          name: 'tea-time',
          category: 'day',
          title: 'Tea',
          gets: 'Tea.',
          reads: 'Your plan.',
          changes: 'Only the plan.',
          before: 'No tea.',
          after: 'Tea at 16:00.',
          say: 'Ask Marcel, add the plugin tea-time',
          kind: 'rule',
          steps: ['plan'],
          hasTable: false,
          sha256: new Bun.CryptoHasher('sha256').update(TEXT).digest('hex'),
          text: TEXT,
        },
      ],
    });
  });

  it('says which plugin needs facts of the user', () => {
    expect(list(folder('tea-time', `${TEXT}\n## Map\n| <name> |\n`)).plugins[0]).toMatchObject({ hasTable: true });
  });

  it('has the order of the categories, then of the places, then of the names', () => {
    const names = list(
      folder('owl', TEXT, cardAt('night', 1)),
      folder('zebra', TEXT, cardAt('day', 2)),
      folder('tiger', TEXT, cardAt('day', 2)),
      folder('wolf', TEXT, cardAt('day', 1))
    ).plugins;

    expect(names.map(({ name }) => name)).toEqual(['wolf', 'tiger', 'zebra', 'owl']);
  });
});

describe('a plugin that goes out', () => {
  it('takes only its folder with it: the others and their order stay', () => {
    const [first] = real.folders;
    const without = { ...real, folders: real.folders.slice(1) };

    expect(catalogProblems(without)).toEqual([]);
    expect(namesIn(indexText(without))).toEqual(namesIn(indexText(real)).filter((name) => name !== first?.name));
  });
});
