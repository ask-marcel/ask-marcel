import { describe, expect, it } from 'bun:test';
import { createClockFake } from '../test-helpers/clock-fake.ts';
import { createFilesFake } from '../test-helpers/files-fake.ts';
import { createLoggerFake } from '../test-helpers/logger-fake.ts';
import { createStoreFake } from '../test-helpers/store-fake.ts';
import { createPlan } from './plan.ts';

// The second day of a run: the calendar drafts of the first day are in the agenda, beside the blocks of the agent.
// Tuesday 2027-01-12, 09:00 in Shanghai.
const NOW = '2027-01-12T01:00:00.000Z';
const [WORKSPACE, HOME, STORE] = ['work', 'work/.marcel', 'work/.marcel/store'];
const [COLLECT, TEXT, PLAN] = [`${HOME}/collect.json`, `${HOME}/plan-text.json`, `${WORKSPACE}/ask-marcel-plan-2027-01-11.md`];
const [START, END] = ['2027-01-12T09:00:00Z', '2027-01-12T09:30:00Z'];

type Row = { readonly start: string; readonly end?: string | null; readonly type: string; readonly text: string };
const block = (type: string, text = 'Do it.', fields: Partial<Row> = {}): Row => ({ start: START, end: END, type, text, ...fields });
const event = (subject: string, start = START, end = END): string =>
  JSON.stringify({ event_id: `id of ${subject}`, start, end, subject, my_response: 'organizer', cancelled: false });

const rowsOf = async (rows: ReadonlyArray<Row>, agenda: ReadonlyArray<string>, meetingNotes: Readonly<Record<string, string>> = {}): Promise<ReadonlyArray<string>> => {
  const texts = {
    [COLLECT]: JSON.stringify({ ok: true, startedAt: NOW, endedAt: NOW, agentPlugins: [], sources: [] }),
    [TEXT]: JSON.stringify({ rows, meetingNotes }),
    [`${HOME}/memory/profile.md`]: '- Time zone: Asia/Shanghai\n',
    [`${STORE}/Calendar/_agenda.jsonl`]: agenda.join('\n'),
  };
  const files = createFilesFake({ folders: { [WORKSPACE]: [] }, texts });
  const places = { workspace: WORKSPACE, home: HOME, store: STORE, version: '1.2.0', computerZone: 'Europe/Paris' };
  await createPlan({ files, reader: createStoreFake({ indexes: {} }), clock: createClockFake(NOW, 0), logger: createLoggerFake(), ...places })(COLLECT, TEXT);
  return (files.written[PLAN] ?? '').split('\n').filter((line) => /^\| .*(?:17:\d\d|10:\d\d)/.test(line));
};

const PREP = '**Prep** Early call with the harbour';
const PREP_ROW = `| 17:00–17:30 | ${PREP} | Do it. |`;
const draftRow = (subject: string): string => `| 17:00–17:30 | Draft | ${subject} |`;

describe('a preparation that is a block of the agent and a calendar draft', () => {
  it('stands one time, with the words of the agent', async () => {
    expect(await rowsOf([block(PREP)], [event('[DRAFT] Prep: Early call with the harbour')])).toEqual([PREP_ROW]);
  });

  it.each([
    ['another case', PREP, '[DRAFT] Prep: early call with the HARBOUR'],
    ['a remark in brackets', '**Prep** Budget talk', '[DRAFT] Prep: Budget talk (pump figures)'],
    ['a shorter name in the plan', '**Follow-up** Harbour call', '[DRAFT] Actions: call with the harbour'],
    ['a remark in the plan', '**Call** pump test (if sent)', '[DRAFT] Call: pump test (15:30 Shanghai)'],
    ['a subject with no sort', '**Call** Marc', '[DRAFT] Call with Marc Sample: pump test'],
    ['a type with no bold', 'Prep: Budget talk', '[DRAFT] Prep: Budget talk'],
    ['signs of another script', '**准备** 预算会议', '[DRAFT] 准备: 预算会议'],
    ['a private meeting', '**Prep** Early call', '[DRAFT] Preparation'],
  ])('also with %s', async (_why, type, subject) => {
    expect(await rowsOf([block(type)], [event(subject)])).toEqual([`| 17:00–17:30 | ${type} | Do it. |`]);
  });

  it('is found by its name in the text of the block', async () => {
    expect(await rowsOf([block('**Prep**', 'read the figures for the Budget talk')], [event('[DRAFT] Prep: Budget talk')])).toEqual([
      '| 17:00–17:30 | **Prep** | read the figures for the Budget talk |',
    ]);
  });

  it('stands one time under "Later this week" too', async () => {
    const [start, end] = ['2027-01-13T02:00:00Z', '2027-01-13T02:30:00Z'];
    expect(await rowsOf([block(PREP, 'Do it.', { start, end })], [event('[DRAFT] Prep: Early call with the harbour', start, end)])).toEqual([
      `| Wednesday 2027-01-13 | 10:00–10:30 | ${PREP} | Do it. |`,
    ]);
  });
});

describe('a calendar draft that no block of the agent names', () => {
  it.each([
    ['another meeting in the same half hour', '**Prep** Line meeting', '[DRAFT] Prep: Board meeting'],
    ['a type of one word with no bold', 'Prep', '[DRAFT] Prep: Board meeting'],
    ['a block with a sort only', '**Focus**', '[DRAFT] Prep: Board meeting'],
    ['a draft with a sort only', '**Focus**', '[DRAFT] Prep:'],
  ])('stays: %s', async (_why, type, subject) => {
    expect(await rowsOf([block(type)], [event(subject)])).toEqual([`| 17:00–17:30 | ${type} | Do it. |`, draftRow(subject)]);
  });

  it.each<[string, Partial<Row>]>([
    ['another start', { start: '2027-01-12T09:15:00Z' }],
    ['another end', { end: '2027-01-12T09:45:00Z' }],
    ['no end', { end: null }],
  ])('stays with %s', async (_why, fields) => {
    const subject = '[DRAFT] Prep: Early call with the harbour';
    expect(await rowsOf([block(PREP, 'Do it.', fields)], [event(subject)])).toContain(draftRow(subject));
  });

  it('stays when the agent wrote a note for it', async () => {
    const subject = '[DRAFT] Prep: Early call with the harbour';
    expect(await rowsOf([block(PREP)], [event(subject)], { [`id of ${subject}`]: 'Bo comes too' })).toEqual([PREP_ROW, draftRow(`${subject} (Bo comes too)`)]);
  });

  it('is not a real meeting: a meeting always stays', async () => {
    const subject = 'Early call with the harbour';
    expect(await rowsOf([block(PREP)], [event(subject)])).toEqual([PREP_ROW, `| 17:00–17:30 | Meeting | ${subject} |`]);
  });
});
