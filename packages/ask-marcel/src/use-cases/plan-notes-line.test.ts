import { describe, expect, it } from 'bun:test';
import { createClockFake } from '../test-helpers/clock-fake.ts';
import { createFilesFake } from '../test-helpers/files-fake.ts';
import { createLoggerFake } from '../test-helpers/logger-fake.ts';
import { createStoreFake } from '../test-helpers/store-fake.ts';
import { createPlan } from './plan.ts';

const [COLLECT, TEXT, PLAN, NEXT] = ['work/collect.json', 'work/text.json', 'work/ask-marcel-plan-2026-12-07.md', 'work/ask-marcel-plan-2026-12-14.md'];
const NOTE = 'Call the bank on Friday.\n\n- Buy a card for Ida.';
const LINE = '## Your notes';

type Fields = Readonly<Record<string, unknown>>;

// One run of `plan` on a day, over the plan of an earlier run.
const planOn = async (day: string, old: Readonly<Record<string, string>>, text: Fields): Promise<string> => {
  const texts = { ...old, [COLLECT]: JSON.stringify({ ok: true, startedAt: `${day}T01:55:00.000Z` }), [TEXT]: JSON.stringify(text) };
  const files = createFilesFake({ folders: { work: Object.keys(old).map((path) => path.slice('work/'.length)) }, texts });
  const places = { workspace: 'work', home: 'work/.marcel', store: 'store', version: '0.1.0', computerZone: 'Asia/Singapore' };
  const plan = createPlan({ files, reader: createStoreFake(), clock: createClockFake(`${day}T02:00:00.000Z`, 0), logger: createLoggerFake(), ...places });
  const made = await plan(COLLECT, TEXT);
  if (!made.ok) throw new Error(made.error.message);
  return files.written[day < '2026-12-14' ? PLAN : NEXT] ?? '';
};

// The owner writes his notes on the first day, under a heading that he can change. Then come two days and a new week.
const threePlansAfter = async (text: Fields, heading = LINE): Promise<ReadonlyArray<string>> => {
  const first = await planOn('2026-12-08', {}, text);
  const at = first.lastIndexOf(`${LINE}\n`);
  const noted = `${first.slice(0, at)}${heading}\n\n${NOTE}\n`;
  const second = await planOn('2026-12-09', { [PLAN]: noted }, text);
  const third = await planOn('2026-12-10', { [PLAN]: second }, text);
  return [second, third, await planOn('2026-12-15', { [PLAN]: third }, text)];
};

const isWhole = (plan: string): boolean => plan.endsWith(`\n${LINE}\n\n${NOTE}\n`) && plan.split('\n## Later this week\n').length === 2 && plan.split('Buy a card').length === 2;

describe('a line of a mail that is the same as the heading of the notes of the owner', () => {
  const mail = `Paul writes:\n${LINE}\nPlease read.`;
  const texts: ReadonlyArray<Fields> = [
    { summary: mail },
    { summary: LINE },
    { summary: `Paul writes:\r\n${LINE}\r\nPlease read.` },
    { summary: `Paul writes:\n\`\`\`\n${LINE}\n\`\`\`` },
    { needToKnow: [mail] },
    { fyi: [mail] },
    { doneSinceLastPlan: [mail] },
    { learned: [mail] },
    { sections: [{ title: 'Alerts', body: mail }] },
    { sections: [{ title: 'Your notes', body: 'Please read.' }] },
  ];

  it('never moves the notes, and never puts a copy of the plan into them, in two more days and in a new week', async () => {
    for (const text of texts) {
      const plans = await threePlansAfter(text);

      expect([text, plans.map((plan) => isWhole(plan))]).toEqual([text, [true, true, true]]);
    }
  });

  it('nor when the owner changed his heading, whatever the form of the line in the mail', async () => {
    const lines = [LINE, '# your notes:', '### Your  notes ', '###### YOUR NOTES'];
    for (const line of lines) {
      const plans = await threePlansAfter({ summary: `Paul writes:\n${line}\nPlease read.` }, '## My notes');

      expect([line, plans.map((plan) => isWhole(plan))]).toEqual([line, [true, true, true]]);
    }
  });

  it('stays to be read as text, one time for each day, and other headings and words stay as they are', async () => {
    const [second = '', third = ''] = await threePlansAfter({ summary: `${mail}\n### Your notes of May\nYour notes\n## Notes` });

    expect(second).toContain('Paul writes:\n\\## Your notes\nPlease read.\n### Your notes of May\nYour notes\n## Notes\n');
    expect(third.split('\n\\## Your notes\n')).toHaveLength(4);
    expect(third).not.toContain(String.raw`\\##`);
  });

  it('a line of that form in the own notes of the owner stays as he wrote it', async () => {
    const own = `${NOTE}\n\n${LINE}\n\nOf the trip.`;
    const plan = await planOn('2026-12-09', { [PLAN]: `# Plan\n\n${LINE}\n\n${own}\n` }, { summary: mail });

    expect(plan.endsWith(`\n${LINE}\n\n${own}\n`)).toBe(true);
  });
});

const first = (text: Fields): Promise<string> => planOn('2026-12-08', {}, text);
const withNotes = (plan: string, notes: string): string => plan.slice(0, plan.lastIndexOf(`${LINE}\n`)) + notes;
const next = (old: string): Promise<string> => planOn('2026-12-09', { [PLAN]: old }, { summary: 'A quiet day.' });

const isRight = (plan: string): boolean => plan.endsWith(`\n${LINE}\n\n${NOTE}\n`) && plan.split('Buy a card').length === 2 && plan.split('\n## Waiting on others\n').length === 2;

describe('the notes in a file that the program wrote: they start below "Later this week"', () => {
  it('nothing is lost when the owner changed his heading and put a mail with the line of the heading into his notes', async () => {
    for (const heading of ['## My notes', '# notes:', '## your notes']) {
      const rest = `${NOTE}\n\n${LINE}\n\nOf the mail.`;
      const plan = await next(withNotes(await first({}), `${heading}\n\n${rest}\n`));

      expect([heading, plan.endsWith(`\n${LINE}\n\n${rest}\n`)]).toEqual([heading, true]);
    }
  });

  it('nothing is lost when a code block above has no end', async () => {
    const plan = await next(withNotes(await first({ summary: 'Paul writes:\n```\nnpm run x' }), `## My notes\n\n${NOTE}\n`));

    expect(isWhole(plan)).toBe(true);
  });

  it('a section that the owner put between "Later this week" and his notes is no start of the notes', async () => {
    const plan = await next(withNotes(await first({}), `## Trip to Lyon\n\nBook the train.\n\n${LINE}\n\n${NOTE}\n`));

    expect(isWhole(plan)).toBe(true);
    expect(plan).not.toContain('Book the train.');
  });

  it('a line of a mail that ends as in Windows is plain text too', async () => {
    expect(await first({ summary: `Paul writes:\r\n${LINE}\r\nPlease read.` })).toContain(`\n\\${LINE}\r\n`);
  });

  it('a heading that the owner made one level lower is the start, and a short name in his notes is not', async () => {
    for (const heading of ['### Your notes', '#### My notes']) {
      const rest = `${NOTE}\n\n## Notes\n\nOf the trip.\n\n# My notes\n\nOf May.`;
      const plan = await next(withNotes(await first({}), `${heading}\n\n${rest}\n`));

      expect([heading, plan.endsWith(`\n${LINE}\n\n${rest}\n`)]).toEqual([heading, true]);
    }
  });

  it('notes that the owner moved to the top stay whole, also with the title "Later this week" in them', async () => {
    const rest = `${NOTE}\n\n## Later this week\n\nOwn words.\n\n## Notes\n\nOf the trip.`;
    for (const heading of [LINE, '# your notes:']) {
      const plan = await next(`# Plan\n\n${heading}\n\n${rest}\n`);

      expect([heading, plan.endsWith(`\n${LINE}\n\n${rest}\n`)]).toEqual([heading, true]);
    }
  });

  it('a mail with the title "Later this week" and a title of notes below it does not start the notes', async () => {
    const mail = 'Paul writes:\n## Later this week\nTwo calls.\n## Notes\nPlease read.';
    const texts = [{ summary: mail }, { sections: [{ title: 'Later this week', body: '## My notes\n\nPlease read.' }] }, { summary: mail.replaceAll('\n', '\r\n') }];
    for (const text of texts) {
      const plans = [...(await threePlansAfter(text)), ...(await threePlansAfter(text, '## My notes'))];

      expect([text, plans.map((plan) => isRight(plan))]).toEqual([text, plans.map(() => true)]);
    }
    expect(await first({ summary: mail })).toContain('Paul writes:\n\\## Later this week\nTwo calls.\n## Notes\n');
  });

  it('with an own section first and a code block above that has no end, the notes below that section still count', async () => {
    const plan = await next(withNotes(await first({ summary: '```' }), `## Trip to Lyon\n\n## My notes\n\n${NOTE}\n`));

    expect(isWhole(plan)).toBe(true);
  });

  it('with no heading of the notes below, the rest of the file counts', async () => {
    const plan = await next(`# Plan\n\n## My notes\n\n${NOTE}\n\n## Later this week\n\nNo other meeting this week.\n`);

    expect(plan).toContain(`\n${LINE}\n\n${NOTE}\n`);
  });
});
