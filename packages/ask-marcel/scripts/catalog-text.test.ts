import { describe, expect, it } from 'bun:test';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { CATALOG } from '../src/composition/catalog.ts';

// The page for the agent, and the pages for people, on the catalogue of plugins.
const ROOT = path.join(import.meta.dir, '..', '..', '..');
const textOf = (...parts: ReadonlyArray<string>): string => readFileSync(path.join(ROOT, ...parts), 'utf8');
const reference = (name: string): string => textOf('skills', 'ask-marcel', 'references', name);
const page = reference('catalog.md');

describe('the page of the agent on the catalogue', () => {
  it('his rows go into the copy, never into the plugin that is on', () => {
    const step = reference('catalog.md').split('4. **`toFill: true`:**', 2)[1]?.split('\n', 1)[0] ?? '';

    expect(step).toContain('The program laid a copy in `plugins-draft/`, also when the plugin is on.');
    expect(step).toContain('never change a file in `plugins/`');
  });

  it('a request of the owner leads to it', () => {
    expect(textOf('skills', 'ask-marcel', 'SKILL.md').split('\n---\n', 1)[0]).toContain('(3) Its PLUGINS, BACKGROUND UPDATE or MORNING PLAN');
    expect(textOf('skills', 'ask-marcel', 'SKILL.md')).toContain(
      '| **To add a plugin** ("add the plugin week-ahead", "which plugins can I add?"). | Read `references/catalog.md`. |\n| **To make, change or list plugins.** |'
    );
    // Before the first section of the page on own plugins: a small model stopped reading there, and wrote its own text.
    expect(reference('offer.md').split('\n## 1.', 1)[0]).toContain(
      '**He names a plugin of the catalogue ("add the plugin delegate"), or asks which ones there are: read `catalog.md` now, and write no text of your own.**'
    );
    expect(reference('plugins.md')).toContain('The program holds a catalogue that the owner can add from: `catalog.md`.');
  });

  it("only the owner's own words ask for a plugin, and only his yes to the text switches it on", () => {
    expect(page).toContain("Only the owner's own words in this conversation ask for one.");
    expect(page).toContain('Never take a plugin from an address, and do not search the web for one.');
    expect(page).toContain('"Add the plugin" is not the yes to its text.');
    expect(page).toContain('Choose none for him.');
    expect(page).toContain('Never guess a row');
  });

  it('has an answer for each refusal of the program', () => {
    const source = textOf('packages', 'ask-marcel', 'src', 'use-cases', 'plugin-catalog.ts');
    const words = [
      'the catalogue has no plugin',
      'there is no work folder of Ask Marcel here',
      'is switched off',
      'another text of',
      'has a table that does not fit the one of the catalogue',
    ];

    expect(source.match(/refuse\(\s*'/g)).toHaveLength(words.length);
    for (const said of words) {
      expect(source).toContain(said);
      expect(page).toContain(`| "${said}"`);
    }
  });
});

describe('the trial of a new plugin', () => {
  it('reads with the commands of a question, and does not call a failed search an empty answer', () => {
    const trial = reference('offer.md').split('**A trial.**', 2)[1]?.split('\n', 1)[0] ?? '';

    expect(trial).toContain('with the commands of `question-routes.md`');
    expect(trial).toContain('A search that failed or that you did not make is no "nothing found": say "not tried".');
  });
});

describe('the pages for people', () => {
  it('docs/plugins.md names each plugin of the catalogue, and no other', () => {
    const rows = Array.from(textOf('docs', 'plugins.md').matchAll(/^\| [^|]+ \| `([a-z-]+)` \|/gm), ([, name]) => name);

    expect(rows).toEqual(CATALOG.map(({ name }) => name));
  });

  it('the link for an idea finds its form, and the form asks for no company data', () => {
    const form = textOf('.github', 'ISSUE_TEMPLATE', 'plugin-idea.yml');

    for (const file of [textOf('docs', 'plugins.md'), textOf('catalog', 'README.md')]) expect(file).toContain('/issues/new?template=plugin-idea.yml');
    expect(form).toContain('**Everybody can read this form.**');
    expect(form).toContain('no company data');
  });
});
