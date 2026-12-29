import { describe, expect, it } from 'bun:test';
import { leftOutOf, planPartsOf } from './plan-file.ts';

const FULL = '# Plan, week of 2026-12-07\n\n- Made: 2026-12-07 09:00 · Updated: **x**\n\n## Need to know\n\n## Tuesday 2026-12-08 (plan made 10:00)\n\n## Decisions for you\n';
const SHORT = `# Plan, Tuesday 2026-12-08\n\n## Now\n\n## Decide\n\n## Meetings\n\n## Notes to self\n\n## Team\n\n${FULL.replace('# Plan, week of 2026-12-07', '# Annex')}`;
const NOTES = '\n## Your notes\n\nMine\n';

describe('the old week file with a first page', () => {
  it('its own five parts are never named as left out, whatever the form of the new file', () => {
    expect(leftOutOf(SHORT + NOTES, SHORT + NOTES)).toEqual([]);
    expect(leftOutOf(SHORT + NOTES, FULL + NOTES)).toEqual([]);
    expect(leftOutOf(FULL + NOTES, SHORT + NOTES)).toEqual([]);
  });

  it('a section of the owner is named, also one on the page, and one with a name of the page in a full plan', () => {
    expect(leftOutOf(SHORT.replace('## Team', '## My calls\n\nAnn\n\n## Team') + NOTES, SHORT + NOTES)).toEqual(['My calls']);
    expect(leftOutOf(`${SHORT}\n## Travel\n${NOTES}`, SHORT + NOTES)).toEqual(['Travel']);
    expect(leftOutOf(`${FULL}\n## Team\n\nMy team list\n${NOTES}`, SHORT + NOTES)).toEqual(['Team']);
  });

  it('a file without the heading of the notes is read to its end', () => {
    expect(leftOutOf(`${SHORT}\n## Travel`, SHORT)).toEqual(['Travel']);
    expect(leftOutOf(`${SHORT}${NOTES}\n## Mine too\n`, SHORT)).toEqual([]);
  });

  it('with no line "# Annex" any more, a title of the page is named: too much is better than nothing', () => {
    expect(leftOutOf(SHORT.replace('# Annex\n', '') + NOTES, SHORT + NOTES)).toEqual(['Now', 'Decide', 'Meetings', 'Notes to self', 'Team']);
  });

  it('gives its day, its stamp and the notes to the next plan', () => {
    expect(planPartsOf(SHORT + NOTES, '2026-12-09')).toEqual({ made: '2026-12-07 09:00', pastDays: ['## Tuesday 2026-12-08 (plan made 10:00)'], notes: 'Mine' });
  });
});
