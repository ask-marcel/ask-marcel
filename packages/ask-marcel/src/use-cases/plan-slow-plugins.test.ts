import { describe, expect, it } from 'bun:test';
import { createClockFake } from '../test-helpers/clock-fake.ts';
import { createFilesFake } from '../test-helpers/files-fake.ts';
import { createLoggerFake } from '../test-helpers/logger-fake.ts';
import { createStoreFake } from '../test-helpers/store-fake.ts';
import { createPlan } from './plan.ts';

const [WORKSPACE, HOME, NOW] = ['work', 'work/.marcel', '2026-12-09T08:00:00.000Z'];
const [COLLECT, TEXT] = [`${HOME}/collect.json`, `${HOME}/plan-text.json`];

type Row = readonly [source: string, seconds: unknown];
// The line of the plan and the one in the answer of the command, for the rows of a collect.
const linesFor = async (...rows: ReadonlyArray<Row>): Promise<{ readonly plan: string | undefined; readonly answer: string | undefined; readonly named: boolean }> => {
  const sources = rows.map(([source, seconds]) => ({ source, status: 'done', seconds }));
  const collected = { ok: true, startedAt: NOW, endedAt: NOW, agentPlugins: [], sources };
  const files = createFilesFake({ folders: { [WORKSPACE]: [] }, texts: { [COLLECT]: JSON.stringify(collected), [TEXT]: '{}' } });
  const places = { workspace: WORKSPACE, home: HOME, store: `${HOME}/store`, version: '1.1.0', computerZone: 'Europe/Paris' };
  const made = await createPlan({ files, reader: createStoreFake({ indexes: {} }), clock: createClockFake(NOW, 0), logger: createLoggerFake(), ...places })(COLLECT, TEXT);
  if (!made.ok) throw new Error(made.error.message);
  const lines = (files.written[made.value.file] ?? '').split('\n');
  return { plan: lines.find((line) => line.startsWith('- The plugin')), answer: made.value.slowPlugins, named: 'slowPlugins' in made.value };
};

const answerFor = async (...rows: ReadonlyArray<Row>): Promise<string | undefined> => {
  const { answer } = await linesFor(...rows);
  return answer;
};
const many = (seconds: number, count: number): ReadonlyArray<Row> => Array.from({ length: count }, (_, at): Row => [`p${at}`, seconds]);

describe('the time of the plugins', () => {
  it('is in the plan and in the answer of the command, with the slowest plugin', async () => {
    const line = 'The plugins took 17 minutes. The slowest: sales-report, 14 minutes.';

    expect(await linesFor(['ask-marcel-office-sync', 18], ['tickets', 130], ['sales-report', 840], ['news', 50])).toEqual({ plan: `- ${line}`, answer: line, named: true });
  });

  it('is there from 5 minutes on, and one plugin has a line of its own', async () => {
    expect(await linesFor(['tickets', 299])).toEqual({ plan: undefined, answer: undefined, named: false });
    expect(await answerFor(['tickets', 300])).toBe('The plugin tickets took 5 minutes.');
  });

  it('counts only plugins: not the copy of Microsoft 365, its clean-up or a source of the first copy', async () => {
    expect(await answerFor(['ask-marcel-office-sync', 1700], ['prune', 600], ['the first copy of Gardn', 600], ['tickets', 60])).toBeUndefined();
    expect(await answerFor(['ask-marcel-office-sync', 1700])).toBeUndefined();
  });

  it('says a short time in words, and leaves out a row with no time', async () => {
    expect(await answerFor(...many(29, 11))).toBe('The plugins took 5 minutes. The slowest: p0, less than a minute.');
    expect(await answerFor(...many(60, 5))).toBe('The plugins took 5 minutes. The slowest: p0, 1 minute.');
    expect(await answerFor(['old', undefined], ['odd', '900'], ['tickets', 300])).toBe('The plugin tickets took 5 minutes.');
  });
});
