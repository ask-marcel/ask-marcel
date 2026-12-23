import { describe, expect, it } from 'bun:test';
import { createClockFake } from '../test-helpers/clock-fake.ts';
import { createFilesFake } from '../test-helpers/files-fake.ts';
import { createLoggerFake } from '../test-helpers/logger-fake.ts';
import { createStoreFake } from '../test-helpers/store-fake.ts';
import { createPlan } from './plan.ts';

const HOME = 'work/.marcel';
const [COLLECT, TEXT] = ['work/collect.json', 'work/text.json'];
const [OLD_NAME, NEW_NAME] = ['auto-chef-plan-2026-12-07.md', 'ask-marcel-plan-2026-12-07.md'];
const OLD_TEXT = [
  '# Plan, week of 2026-12-07',
  '',
  '- Made: 2026-12-07 09:00 · Updated: **2026-12-07 18:00**',
  '',
  '## Monday 2026-12-07 (plan made 09:00)',
  '',
  'A quiet day.',
  '',
  '## Your notes',
  '',
  'Call the bank on Friday.',
  '',
].join('\n');

describe('a plan in a week that began with the old file name', () => {
  it('goes on in a file with the new name, with the days and the notes of the owner, and the old file stays with a line to the new one', async () => {
    const texts = { [COLLECT]: JSON.stringify({ ok: true, startedAt: '2026-12-08T01:55:00.000Z' }), [TEXT]: '{}', [`work/${OLD_NAME}`]: OLD_TEXT };
    const files = createFilesFake({ folders: { work: [OLD_NAME] }, texts });
    const places = { workspace: 'work', home: HOME, store: 'store', version: '0.1.0', computerZone: 'Asia/Singapore' };
    const plan = createPlan({ files, reader: createStoreFake(), clock: createClockFake('2026-12-08T02:00:00.000Z', 0), logger: createLoggerFake(), ...places });

    expect(await plan(COLLECT, TEXT)).toMatchObject({ ok: true, value: { file: `work/${NEW_NAME}`, previous: OLD_NAME } });

    const written = files.written[`work/${NEW_NAME}`];
    expect(written).toContain('- Made: 2026-12-07 09:00');
    expect(written).toContain('A quiet day.');
    expect(written).toEndWith('## Your notes\n\nCall the bank on Friday.\n');
    expect(files.written[`work/${OLD_NAME}`]).toBe(`${OLD_TEXT.trimEnd()}\n\nThis plan goes on in [${NEW_NAME}](${NEW_NAME})\n`);
    expect(files.written[`${HOME}/runs/2026-12-08T01-55-00Z/plan-before.md`]).toBe(OLD_TEXT);
  });
});
