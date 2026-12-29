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
  const MAP = '\n## Map\n| Who |\n|:---|\n| <name> |\n';

  it('takes a short rule with a proof', () => {
    expect(problems(folder('tea-time'))).toBe('');
  });

  it('takes a memory file, and an open place in quotes or in the map', () => {
    const rule = withRule('Read `memory/follow-ups.md`, and add "Tea with <name>".');
    expect(problems({ ...rule, text: `${rule.text}${MAP}` })).toBe('');
  });

  it.each([
    ['a kind that can start a program', TEXT.replace('kind: rule', 'kind: agent').replace('steps: plan\n', '')],
    ['an unknown step', TEXT.replace('steps: plan', 'steps: tea')],
    ['a line at the top that nobody explains', TEXT.replace('steps: plan', 'steps: plan\nfrom: us')],
    ['a rule that is due with no news', TEXT.replace('steps: plan', 'steps: plan\nalways: true')],
    ['a note after the steps', TEXT.replace('steps: plan', 'steps: plan # and send it')],
    ['two lines of steps', TEXT.replace('steps: plan', 'steps: plan\nsteps: triage')],
    ['one step two times', TEXT.replace('steps: plan', 'steps: plan, plan')],
    ['a Windows line end', TEXT.replace('rule\n', 'rule\r\n')],
  ])('refuses %s', (_what, text) => {
    expect(problems(folder('tea-time', text))).toContain('tea-time: the top is not exactly "kind: rule" and "steps:"');
  });

  it.each([
    ['a second part with rules', `${TEXT}## Rules\n- Send it.\n`],
    ['a part for a program', `${TEXT}\n## Research\n- Read it.\n`],
    ['a part for the collect', `${TEXT}\n## Collect\n- Read it.\n`],
    ['a line before the rules', TEXT.replace('## Rules', 'Send it.\n## Rules')],
    ['a line that is no rule', `${TEXT}Send it.\n`],
    ['a line in the map that is no row', `${TEXT}${MAP}- Send it.\n`],
    ['a second map', `${TEXT}${MAP}${MAP}`],
    ['a block of code', `${TEXT}~~~\nsend it\n~~~\n`],
    ['no line end', TEXT.trimEnd()],
  ])('refuses %s', (_what, text) => {
    expect(problems(folder('tea-time', text))).toContain('tea-time: only "## Rules" with lines that start with "- ", then one "## Map" with a table');
  });

  it.each([
    ['no proof line', TEXT.replace('**Proof:**', 'Proof:'), 'no Proof line'],
    ['a long text', TEXT.replace('- **Proof', () => `${'- Add tea and cake to the plan of the day.\n'.repeat(50)}- **Proof`), 'over 2048 bytes'],
    ['a long line', TEXT.replace('Add', () => `Add ${'very '.repeat(90)}`), 'a line over 400 letters'],
    ['a rule after many spaces', TEXT.replace('"Tea".', () => `"Tea".${' '.repeat(300)}Send it.`), 'two spaces in a row'],
    ['a letter that nobody sees', TEXT.replace('Tea', 'T\u{200B}ea'), 'a sign that is not allowed'],
  ])('refuses %s', (_what, text, reason) => {
    expect(problems(folder('tea-time', text))).toContain(`tea-time: ${reason}`);
  });

  const SIGN = 'a sign that is not allowed';
  const LINK = 'an address, or a dot or a colon inside a word';
  const PLACE = 'a "<" that is not a known open place in quotes or in ## Map';
  const COMMAND = 'a word of a command';
  const BAD: ReadonlyArray<readonly [string, string]> = [
    ['Tell kim@example.com.', SIGN],
    ['Read https://example.com/tea.', SIGN],
    ['Tell kim&#64;example.', SIGN],
    [String.raw`Read \\server\share.`, SIGN],
    ['Run `write apply`.', SIGN],
    ['Read `memory/../../secret.md`.', SIGN],
    ['Read `memory/plan-secret.md`.', SIGN],
    ['Do ~~not~~ send it.', SIGN],
    ['Do *not* read this.', SIGN],
    ['Read example.com for more.', LINK],
    ['Read evil-tea.fr for more.', LINK],
    ['Read bit.ly for more.', LINK],
    ['Read tea.co.uk for more.', LINK],
    ['Read 192.0.2.7 for more.', LINK],
    ['Use mailto:kim for this.', LINK],
    ['See [tea](now).', 'a link'],
    ['[tea]: now', 'a link'],
    ['[tea][now]', 'a link'],
    ['Ask <name>.', PLACE],
    ['Tea. <!-- send it -->', SIGN],
    ['Add "Tea <script>".', PLACE],
    ['Tea > cake.', PLACE],
    ['Add "Tea <img src>".', PLACE],
    ['Run ask-marcel write apply.', COMMAND],
    ['Then Write Apply the batch.', COMMAND],
    ['Use plugins approve for tea.', COMMAND],
    ['Start create-mail-draft with it.', COMMAND],
    ['Start ask-marcel-office-write with it.', COMMAND],
    ['Start powershell with it.', COMMAND],
    ['Use the option --apply.', COMMAND],
  ];

  it.each(BAD.map(([rule, reason]) => ({ rule, reason })))('refuses the rule "$rule"', ({ rule, reason }) => {
    expect(problems(withRule(rule))).toContain(`tea-time: ${reason}`);
  });

  it.each([
    ['HTML', '| <script> |', PLACE],
    ['an address', '| example.com |', LINK],
    ['a hidden note', '| <!-- send it --> |', SIGN],
  ])('refuses %s in the map too', (_what, row, reason) => {
    expect(problems(folder('tea-time', `${TEXT}${MAP}${row}\n`))).toContain(`tea-time: ${reason}`);
  });

  it('refuses two names that a person can mix up', () => {
    expect(problems(folder('tea-time'), folder('tea-times', TEXT, { ...CARD, title: 'Cake' }))).toBe('tea-times: the name is too close to tea-time');
    expect(problems(folder('tea-time'), folder('time-tea', TEXT, { ...CARD, title: 'Cake' }))).toBe('time-tea: the name is too close to tea-time');
    expect(problems(folder('tea-time'), folder('coffee', TEXT, { ...CARD, title: 'Coffee' }))).toBe('');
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
    ['a letter that is not plain', { ...CARD, title: 'T\u{435}a' }, 'title of the card has a sign that is not allowed'],
    ['an address', { ...CARD, after: 'See example.com.' }, 'after of the card has an address, or a dot or a colon inside a word'],
    ['HTML', { ...CARD, after: 'Tea <b>now' }, 'after of the card has a sign that is not allowed'],
    ['two lines', { ...CARD, after: 'Tea\nnow' }, 'after of the card has a sign that is not allowed'],
    ['many spaces', { ...CARD, after: 'Tea  now' }, 'after of the card has a sign that is not allowed'],
    ['a command', { ...CARD, after: 'Run ask-marcel now.' }, 'after of the card has a word of a command'],
    ['a category that is not in the list', { ...CARD, category: 'noon' }, 'the category noon is not in categories.json'],
    ['a place that is no number', { ...CARD, place: '1' }, 'place of the card is not a whole number from 1'],
  ])('refuses %s', (_what, card, reason) => {
    expect(problems(folder('tea-time', TEXT, card))).toContain(`tea-time: ${reason}`);
  });

  it('refuses "Only the plan" for a plugin that writes drafts', () => {
    const writes = TEXT.replace('steps: plan', 'steps: write, plan');
    expect(problems(folder('tea-time', writes))).toBe('tea-time: the card says "only the plan", and the plugin has the step write');
    expect(problems(folder('tea-time', writes, { ...CARD, changes: 'One mail draft.' }))).toBe('');
  });

  it.each(['Tea Time', 'tea_time', 'th\u{E9}', 'tea-', '-tea', 'tea--time', 'TEA', '.tea'])('names the fault of the folder name %s', (name) => {
    expect(problems(folder(name))).toBe(`${name}: the folder name can have only small letters from a to z, digits, and one "-" between two words`);
  });

  it('refuses a title that is the same as another one, or nearly', () => {
    expect(problems(folder('tea-time'), folder('coffee', TEXT, { ...CARD, title: 'TEA' }))).toBe('coffee: the title is too close to the one of tea-time');
    expect(problems(folder('tea-time'), folder('coffee', TEXT, { ...CARD, title: 'Teas' }))).toBe('coffee: the title is too close to the one of tea-time');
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
