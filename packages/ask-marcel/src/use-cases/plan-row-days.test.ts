import { describe, expect, it } from 'bun:test';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { createClockFake } from '../test-helpers/clock-fake.ts';
import type { FilesFake } from '../test-helpers/files-fake.ts';
import { createFilesFake } from '../test-helpers/files-fake.ts';
import { createLoggerFake } from '../test-helpers/logger-fake.ts';
import { createStoreFake } from '../test-helpers/store-fake.ts';
import { createPlan } from './plan.ts';

// Monday 2027-01-11, 09:00 in Shanghai. Midnight there is 16:00 UTC of the day before.
const NOW = '2027-01-11T01:00:00.000Z';
const [WORKSPACE, HOME, STORE] = ['work', 'work/.marcel', 'work/.marcel/store'];
const [COLLECT, TEXT, PLAN] = [`${HOME}/collect.json`, `${HOME}/plan-text.json`, `${WORKSPACE}/ask-marcel-plan-2027-01-11.md`];
const TODAY_HEAD = '## Monday 2027-01-11';

type Row = { readonly start: string; readonly end?: string; readonly type: string; readonly text: string };
const row = (type: string, start: string, end?: string): Row => ({ start, ...(end !== undefined && { end }), type, text: 'Do it.' });
const meeting = (id: string, start: string, end: string): string => JSON.stringify({ event_id: id, start, end, subject: id, my_response: 'accepted', cancelled: false });

type Made = { readonly files: FilesFake; readonly message: string; readonly today: ReadonlyArray<string>; readonly later: ReadonlyArray<string> };
const rowsUnder = (plan: string, head: string): ReadonlyArray<string> => {
  const part = plan.split('\n## ').find((section) => `## ${section}`.startsWith(head)) ?? '';
  return part.split('\n').filter((line) => line.startsWith('| ') && !/^\| (Time|Day) /.test(line));
};
const planOf = async (rows: ReadonlyArray<Row>, { now = NOW, agenda = [] }: { readonly now?: string; readonly agenda?: ReadonlyArray<string> } = {}): Promise<Made> => {
  const collected = { ok: true, startedAt: now, endedAt: now, agentPlugins: [], sources: [] };
  const texts = {
    [COLLECT]: JSON.stringify(collected),
    [TEXT]: JSON.stringify({ rows }),
    [`${HOME}/memory/profile.md`]: '- Time zone: Asia/Shanghai\n',
    [`${STORE}/Calendar/_agenda.jsonl`]: agenda.join('\n'),
  };
  const files = createFilesFake({ folders: { [WORKSPACE]: [] }, texts });
  const places = { workspace: WORKSPACE, home: HOME, store: STORE, version: '1.1.0', computerZone: 'Europe/Paris' };
  const made = await createPlan({ files, reader: createStoreFake({ indexes: {} }), clock: createClockFake(now, 0), logger: createLoggerFake(), ...places })(COLLECT, TEXT);
  const plan = files.written[PLAN] ?? '';
  return { files, message: made.ok ? '' : made.error.message, today: rowsUnder(plan, TODAY_HEAD), later: rowsUnder(plan, '## Later this week') };
};

describe('a block of the agent on another day than today', () => {
  it('is under "Later this week" with its day, in order with the meetings', async () => {
    const agenda = [meeting('Budget talk', '2027-01-12T01:00:00Z', '2027-01-12T02:00:00Z'), meeting('Review', '2027-01-13T01:00:00Z', '2027-01-13T02:00:00Z')];
    const { today, later } = await planOf([row('**Follow-up** Budget talk', '2027-01-12T02:00:00Z', '2027-01-12T02:30:00Z'), row('**Focus**', '2027-01-11T03:00:00Z')], { agenda });

    expect(today).toEqual(['| 11:00 | **Focus** | Do it. |']);
    expect(later).toEqual([
      '| Tuesday 2027-01-12 | 09:00–10:00 | Meeting | Budget talk |',
      '| Tuesday 2027-01-12 | 10:00–10:30 | **Follow-up** Budget talk | Do it. |',
      '| Wednesday 2027-01-13 | 09:00–10:00 | Meeting | Review |',
    ]);
  });

  it('is found by midnight in the zone of the owner, and with no end it has only its hour', async () => {
    const { today, later } = await planOf([row('Last', '2027-01-11T15:59:00Z'), row('First', '2027-01-11T16:00:00Z'), row('Early', '2027-01-10T16:00:00Z')]);

    expect(today).toEqual(['| 00:00 | Early | Do it. |', '| 23:59 | Last | Do it. |']);
    expect(later).toEqual(['| Tuesday 2027-01-12 | 00:00 | First | Do it. |']);
  });

  it('is on the day when it begins, also when it ends on the next one', async () => {
    const { today, later } = await planOf([row('Night', '2027-01-11T15:30:00Z', '2027-01-11T16:30:00Z'), row('Sunday', '2027-01-17T15:30:00Z', '2027-01-17T16:30:00Z')]);

    expect(today).toEqual(['| 23:30–00:30 (+1) | Night | Do it. |']);
    expect(later).toEqual(['| Sunday 2027-01-17 | 23:30–00:30 (+1) | Sunday | Do it. |']);
  });

  it('refuses the text when the plan does not show that day: each row is named, and no file changes', async () => {
    const { files, message } = await planOf([row('Next', '2027-01-17T16:00:00Z'), row('Good', '2027-01-12T02:00:00Z'), row('Old', '2027-01-10T15:59:00Z')]);

    expect(message).toBe(
      `cannot use the plan text in ${TEXT}: this plan shows blocks from 2027-01-11 to 2027-01-17 (Asia/Shanghai). On another day: "Next" on Monday 2027-01-18 00:00, "Old" on Sunday 2027-01-10 23:59. Correct the time, or take the row out and keep the work as an item with a due day`
    );
    expect(files.written).toEqual({});
  });

  it('needs no owner: the page says how a run with nobody there still gets a plan', () => {
    const page = readFileSync(path.join(import.meta.dir, '..', '..', '..', '..', 'skills', 'ask-marcel', 'references', 'plan-commands.md'), 'utf8');

    expect(page).toContain('take it out of `rows` and add an item with a `due`');
    expect(page).toContain('do not run `done`, and write no `<pending-file>`');
  });

  it('on a Sunday, only today is left', async () => {
    const now = '2027-01-17T01:00:00.000Z';
    const { message } = await planOf([row('Prep', '2027-01-18T01:00:00Z')], { now });

    expect(message).toContain('from 2027-01-17 to 2027-01-17 (Asia/Shanghai). On another day: "Prep" on Monday 2027-01-18 09:00.');
  });
});
