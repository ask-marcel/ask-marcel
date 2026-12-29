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

type Row = { readonly start: string; readonly end?: string | null; readonly type: string; readonly text: string; readonly eventId?: string };
const block = (type: string, fields: Partial<Row> = {}): Row => ({ start: START, end: END, type, text: 'Do it.', ...fields });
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
const SUBJECT = '[DRAFT] Prep: Early call with the harbour';
const SAME = { eventId: `id of ${SUBJECT}` };
const draftRow = (subject: string): string => `| 17:00–17:30 | Draft | ${subject} |`;

describe('a block of the agent that names its calendar draft', () => {
  it('stands one time, with the words of the agent', async () => {
    expect(await rowsOf([block(PREP, SAME)], [event(SUBJECT)])).toEqual([PREP_ROW]);
  });

  it('stands one time under "Later this week" too', async () => {
    const [start, end] = ['2027-01-13T02:00:00Z', '2027-01-13T02:30:00Z'];
    expect(await rowsOf([block(PREP, { start, end, ...SAME })], [event(SUBJECT, start, end)])).toEqual([`| Wednesday 2027-01-13 | 10:00–10:30 | ${PREP} | Do it. |`]);
  });

  it.each<[string, Partial<Row>]>([
    ['another start', { start: '2027-01-12T09:15:00Z' }],
    ['another end', { end: '2027-01-12T09:45:00Z' }],
    ['no end', { end: null }],
  ])('does not hide it with %s', async (_why, fields) => {
    expect(await rowsOf([block(PREP, { ...SAME, ...fields })], [event(SUBJECT)])).toContain(draftRow(SUBJECT));
  });

  it('does not hide it when the agent wrote a note for it', async () => {
    expect(await rowsOf([block(PREP, SAME)], [event(SUBJECT)], { [SAME.eventId]: 'Bo comes too' })).toEqual([PREP_ROW, draftRow(`${SUBJECT} (Bo comes too)`)]);
  });

  it('never hides a real meeting', async () => {
    const subject = 'Early call with the harbour';
    expect(await rowsOf([block(PREP, { eventId: `id of ${subject}` })], [event(subject)])).toEqual([PREP_ROW, `| 17:00–17:30 | Meeting | ${subject} |`]);
  });

  it('is refused when the id is no text', async () => {
    const wrong = [{ ...block(PREP), eventId: 7 }] as unknown as ReadonlyArray<Row>;
    expect(await rowsOf(wrong, [event(SUBJECT)])).toEqual([]);
  });
});

describe('a calendar draft that no block of the agent names by its id', () => {
  it.each([
    ['the same name', PREP, SUBJECT],
    ['another sort of block', '**Prep** Budget talk', '[DRAFT] Actions: Budget talk'],
    ['one common word', '**Prep** Budget with Ida: then call Paul back', '[DRAFT] Prep: Call'],
    ['a private meeting', '**Focus** Write the offer', '[DRAFT] Preparation'],
  ])('stays at the same time: %s', async (_why, type, subject) => {
    expect(await rowsOf([block(type)], [event(subject)])).toEqual([`| 17:00–17:30 | ${type} | Do it. |`, draftRow(subject)]);
  });

  it('stays beside a block with another id', async () => {
    expect(await rowsOf([block(PREP, { eventId: 'another' })], [event(SUBJECT)])).toEqual([PREP_ROW, draftRow(SUBJECT)]);
  });
});
