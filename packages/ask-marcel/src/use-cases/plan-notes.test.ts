import { describe, expect, it } from 'bun:test';
import { createClockFake } from '../test-helpers/clock-fake.ts';
import { createFilesFake } from '../test-helpers/files-fake.ts';
import { createLoggerFake } from '../test-helpers/logger-fake.ts';
import { createStoreFake } from '../test-helpers/store-fake.ts';
import { createPlan } from './plan.ts';

const HOME = 'work/.marcel';
const [COLLECT, TEXT, PLAN] = ['work/collect.json', 'work/text.json', 'work/ask-marcel-plan-2026-12-07.md'];
const NOTE = 'Call the bank on Friday.';

// A new plan over an old week file that ends with these lines: the text of the new file, and what the command prints.
const planOver = async (old: ReadonlyArray<string>, text: Readonly<Record<string, unknown>> = {}): Promise<{ readonly plan: string; readonly summary: unknown }> => {
  const day = ['# Plan, week of 2026-12-07', '', '- Made: 2026-12-07 09:00 · Updated: **2026-12-07 18:00**', '', '## Monday 2026-12-07 (plan made 09:00)', '', 'A quiet day.', ''];
  const texts = { [COLLECT]: JSON.stringify({ ok: true, startedAt: '2026-12-08T01:55:00.000Z' }), [TEXT]: JSON.stringify(text), [PLAN]: [...day, ...old].join('\n') };
  const files = createFilesFake({ folders: { work: [] }, texts });
  const places = { workspace: 'work', home: HOME, store: 'store', version: '0.1.0', computerZone: 'Asia/Singapore' };
  const plan = createPlan({ files, reader: createStoreFake(), clock: createClockFake('2026-12-08T02:00:00.000Z', 0), logger: createLoggerFake(), ...places });
  const result = await plan(COLLECT, TEXT);
  return { plan: files.written[PLAN] ?? '', summary: result.ok ? result.value : result.error };
};

describe('the text that the owner wrote in the week file', () => {
  it('the notes come back whatever the form of their heading: a space, another case, a colon, another level, or a short name', async () => {
    const headings = ['## Your notes ', '## your Notes', '##  Your  notes:', '# Your notes', '## Notes', '## my notes :', '## Your notes\t'];

    for (const heading of headings) {
      const { plan, summary } = await planOver([heading, '', NOTE, '']);

      expect([heading, plan.endsWith(`## Your notes\n\n${NOTE}\n`)]).toEqual([heading, true]);
      expect(summary).not.toHaveProperty('leftOut');
    }
  });

  it('the full name wins over a short one, and of two short names the last one is the section of the notes', async () => {
    const full = await planOver(['## Notes', '', 'Of the run.', '', '## Your notes', '', NOTE, '', '## Notes', '', 'A second list.', '']);
    const short = await planOver(['## Notes', '', 'Of the run.', '', '## Notes', '', NOTE, '']);

    expect(full.plan.endsWith(`## Your notes\n\n${NOTE}\n\n## Notes\n\nA second list.\n`)).toBe(true);
    expect(short.plan.endsWith(`## Your notes\n\n${NOTE}\n`)).toBe(true);
  });

  it('the exact heading wins over each other form, and a short name in a sub-heading or in a code block is never the section of the notes', async () => {
    const decoys = ['### Your notes', '## your notes', '# Your notes'];
    for (const decoy of decoys) {
      const { plan, summary } = await planOver(['## Trip to Lyon', '', decoy, '', 'Of the trip.', '', '## Books', '', '## Your notes', '', NOTE, '']);

      expect([decoy, plan.endsWith(`## Your notes\n\n${NOTE}\n`), plan.includes('Of the trip.')]).toEqual([decoy, true, false]);
      expect(summary).toMatchObject({ leftOut: expect.arrayContaining(['Trip to Lyon', 'Books']) as unknown });
    }
    const short = await planOver(['## Notes', '', NOTE, '', '### Notes', '', 'Below.', '', '```bash', '# notes', '```', '~~~', '# My notes', '~~~', '']);
    expect(short.plan).toContain(`## Your notes\n\n${NOTE}\n\n### Notes\n`);
    const none = await planOver(['## Books', '', '### My notes', '', '```', '## My notes:', '```', '']);
    expect(none.plan.endsWith('Each run keeps this section as it is.\n')).toBe(true);
  });

  it('the first plan of a new week names the sections of the owner in the file of the week before', async () => {
    const files = createFilesFake({
      folders: { work: ['ask-marcel-plan-2026-12-07.md'] },
      texts: {
        [COLLECT]: JSON.stringify({ ok: true, startedAt: '2026-12-15T01:55:00.000Z' }),
        [TEXT]: '{}',
        [PLAN]: ['# Plan', '', '## Monday 2026-12-07', '', '## Trip to Lyon', '', '## Your notes', '', NOTE, ''].join('\n'),
      },
    });
    const places = { workspace: 'work', home: HOME, store: 'store', version: '0.1.0', computerZone: 'Asia/Singapore' };
    const plan = createPlan({ files, reader: createStoreFake(), clock: createClockFake('2026-12-15T02:00:00.000Z', 0), logger: createLoggerFake(), ...places });

    expect(await plan(COLLECT, TEXT)).toMatchObject({ ok: true, value: { previous: 'ask-marcel-plan-2026-12-07.md', leftOut: ['Trip to Lyon'] } });
    expect(files.written['work/ask-marcel-plan-2026-12-14.md']).toEndWith(`## Your notes\n\n${NOTE}\n`);
  });

  it('a title that only contains the word, or a line that is not a heading, is not the notes', async () => {
    const { plan } = await planOver(['## Notes of the meeting', '', 'x', '', 'Your notes', '', '#Your notes', '', '## Your notes', '', NOTE, '']);

    expect(plan.endsWith(`## Your notes\n\n${NOTE}\n`)).toBe(true);
    expect(plan).not.toContain('Notes of the meeting');
  });

  it('plan names each section that the owner added above his notes and that the new file does not have, and no section that the code or the run writes again', async () => {
    const generated = ['## Tuesday 2026-12-08 (plan made 08:00)', '', '## Mail clean-up (proposed 08:00)', '', '## Need to know (2026-12-07)', '', '## Decisions for you', ''];
    const old = [...generated, '## Calendar drafts', '', 'Old.', '', '## Trip to Lyon', '', 'Book the train.', '', '## Your notes', '', NOTE, '', '## My list', ''];
    const { plan, summary } = await planOver(old, { sections: [{ title: 'Calendar Drafts', body: 'New.' }] });

    expect(summary).toMatchObject({ before: `${HOME}/runs/2026-12-08T01-55-00Z/plan-before.md`, leftOut: ['Trip to Lyon'] });
    expect(plan.endsWith(`## Your notes\n\n${NOTE}\n\n## My list\n`)).toBe(true);
  });

  it('a file with no notes at all names its own sections too, and gives the default text of the notes', async () => {
    const { plan, summary } = await planOver(['## Trip to Lyon', '', 'Book the train.', '']);

    expect(summary).toMatchObject({ leftOut: ['Trip to Lyon'] });
    expect(plan.endsWith('Each run keeps this section as it is.\n')).toBe(true);
  });

  it('a file with no notes keeps its last line, whether it is the text of a past day or the title of a section', async () => {
    const day = await planOver(['The last line.']);
    const titles = await planOver(['## Trip (Lyon) in May', '', 'Say ## Your notes', '', '## Wednesday 2026-12-09 (plan made 08:00)', '', '## Books']);

    expect(day.plan).toContain('A quiet day.\n\nThe last line.\n');
    expect(titles.summary).toMatchObject({ leftOut: ['Trip (Lyon) in May', 'Books'] });
  });
});
