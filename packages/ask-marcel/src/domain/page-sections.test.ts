import { describe, expect, it } from 'bun:test';
import { manyItems, NO_TEXT, viewOf } from '../test-helpers/page-world.ts';
import type { PlanText } from './plan-text.ts';
import { parsePlanText } from './plan-text.ts';
import { readerWords } from './reader-words.ts';
import { renderWeek } from './week-file.ts';

type Sections = PlanText['sections'];
const own = (title: string, plugin = 'week-ahead'): Sections[number] => ({ title, body: 'Two meetings need work.', plugin });
const weekOf = (sections: Sections, count = 240): string => {
  const week = renderWeek(viewOf({ items: manyItems(count), text: { ...NO_TEXT, sections } }), '');
  return week.ok ? week.value.plan : '';
};
const pageOf = (sections: Sections): string => weekOf(sections).split('\n# Annex\n', 1)[0] ?? '';
const lineOf = (sections: Sections): string | undefined =>
  pageOf(sections)
    .split('\n')
    .find((line) => line.startsWith('Also in the [annex]'));

describe('the line of the first page on the sections of plugins', () => {
  it('names all of them in one line with one link, and the sections stand in the annex', () => {
    const sections = [own('Week ahead'), { title: 'Clean-up', body: 'x' }, own(' Travel  day ', 'travel-day')];

    expect(lineOf(sections)).toBe('Also in the [annex](#annex): Week ahead, Travel day.');
    expect(pageOf(sections)).not.toContain('Clean-up');
    expect(weekOf(sections).split('\n# Annex\n', 2)[1]).toContain('\n## Week ahead\n\nTwo meetings need work.');
  });

  it('is not there with no section of a plugin, and a short plan has no such line', () => {
    expect(lineOf([])).toBeUndefined();
    expect(lineOf([{ title: 'Clean-up', body: 'x' }, own('Empty', ' ')])).toBeUndefined();
    expect(weekOf([own('Week ahead')], 1)).not.toContain('Also in the');
  });

  it('stays short: the name of a link only, a title one time, 8 words of a title and 5 titles', () => {
    expect(lineOf([own('[Customers](customers.md)'), own('Customers', 'other')])).toBe('Also in the [annex](#annex): Customers.');
    expect(lineOf([own('[](customers.md)'), own('Next')])).toBe('Also in the [annex](#annex): Next.');
    expect(lineOf([own('[](customers.md)')])).toBeUndefined();
    const german = 'Vorbereitung der Geschäftsführungssitzung, Zusammenfassung der Quartalsergebnisse Süddeutschland';
    const [fits, long] = ['😀'.repeat(120), '😀'.repeat(121)];
    expect(lineOf([own(german)])).toBe(`Also in the [annex](#annex): ${german}.`);
    expect(lineOf([own(fits)])).toBe(`Also in the [annex](#annex): ${fits}.`);
    expect(lineOf([own(long)])).toBe(`Also in the [annex](#annex): ${fits}….`);
    expect(lineOf([own('one two three four five six seven eight nine')])).toBe('Also in the [annex](#annex): one two three four five six seven eight….');
    expect(lineOf(['A', 'B', 'C', 'D', 'E'].map((title) => own(title)))).toBe('Also in the [annex](#annex): A, B, C, D, E.');
    expect(lineOf(['A', 'B', 'C', 'D', 'E', 'F', 'G'].map((title) => own(title)))).toBe('Also in the [annex](#annex): A, B, C, D, E, and 2 more.');
  });

  it('counts in the 700 words of the page', () => {
    const long = Array.from({ length: 5 }, (_, at) => own(`${at} two three four five six seven eight`));

    expect(readerWords(pageOf(long))).toBeLessThanOrEqual(700);
    expect(lineOf(long)).toBeDefined();
  });

  it('the text file takes the name of the plugin, and refuses another form', () => {
    const good = parsePlanText(JSON.stringify({ sections: [own('Week ahead')] }));
    const bad = parsePlanText(JSON.stringify({ sections: [{ ...own('Week ahead'), plugin: 3 }] }));

    expect(good).toMatchObject({ ok: true, value: { sections: [{ title: 'Week ahead', plugin: 'week-ahead' }] } });
    expect(bad).toEqual({ ok: false, error: { message: 'sections must be a list of sections with title and body' } });
  });
});
