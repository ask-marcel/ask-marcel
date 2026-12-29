import { describe, expect, it } from 'bun:test';
import { runStamp } from '../domain/run-stamp.ts';
import { createClockFake } from '../test-helpers/clock-fake.ts';
import { createFilesFake } from '../test-helpers/files-fake.ts';
import { createLoggerFake } from '../test-helpers/logger-fake.ts';
import { createStoreFake } from '../test-helpers/store-fake.ts';
import { createPlan } from './plan.ts';

// The owner moved a call, and the run proposes to move its calendar draft. The plan is written before the owner's yes.
// Tuesday 2027-01-12, 09:00 in Shanghai. The draft stands today from 15:30 to 16:00.
const NOW = '2027-01-12T01:00:00.000Z';
const [WORKSPACE, HOME, STORE] = ['work', 'work/.marcel', 'work/.marcel/store'];
const [COLLECT, TEXT, PLAN] = [`${HOME}/collect.json`, `${HOME}/plan-text.json`, `${WORKSPACE}/ask-marcel-plan-2027-01-11.md`];
const WRITES = `${HOME}/runs/${runStamp(new Date(NOW))}/writes`;
const SUBJECT = '[DRAFT] Call: pump test';
const EVENT = { event_id: 'ev-1', start: '2027-01-12T07:30:00Z', end: '2027-01-12T08:00:00Z', subject: SUBJECT, my_response: 'organizer', cancelled: false };

type Options = Readonly<Record<string, string>>;
const opsOf = (options: Options, command = 'update-calendar-draft'): string => JSON.stringify({ calendar: [{ why: 'The call moved', command, options }] });

const callRow = async (ops: string, text: object = {}): Promise<string> => {
  const texts = {
    [COLLECT]: JSON.stringify({ ok: true, startedAt: NOW, endedAt: NOW, agentPlugins: [], sources: [] }),
    [TEXT]: JSON.stringify(text),
    [`${HOME}/memory/profile.md`]: '- Time zone: Asia/Shanghai\n',
    [`${STORE}/Calendar/_agenda.jsonl`]: JSON.stringify(EVENT),
    [`${WRITES}/calls/ops.json`]: ops,
  };
  const entries = { [WRITES]: [{ name: 'calls', isFolder: true, modifiedAt: NOW }] };
  const files = createFilesFake({ folders: { [WORKSPACE]: [] }, texts, entries });
  const places = { workspace: WORKSPACE, home: HOME, store: STORE, version: '1.2.0', computerZone: 'Europe/Paris' };
  await createPlan({ files, reader: createStoreFake({ indexes: {} }), clock: createClockFake(NOW, 0), logger: createLoggerFake(), ...places })(COLLECT, TEXT);
  return (files.written[PLAN] ?? '').split('\n').find((line) => line.includes(SUBJECT)) ?? '';
};

const STAYS = `| 15:30–16:00 | Draft | ${SUBJECT} |`;
const moved = (words: string): string => `| 15:30–16:00 | Draft | ${SUBJECT}: after your yes it moves to ${words} in your calendar |`;

describe('a calendar draft that the batch of this run moves', () => {
  it.each([
    ['another day', '2027-01-13T16:00', 'Wednesday 2027-01-13 16:00'],
    ['another hour of the same day', '2027-01-12T16:00', 'Tuesday 2027-01-12 16:00'],
    ['the same hour of another day', '2027-01-13T15:30', 'Wednesday 2027-01-13 15:30'],
    ['a whole day', '2027-01-15', 'Friday 2027-01-15'],
  ])('says where it goes: %s', async (_why, start, words) => {
    expect(await callRow(opsOf({ 'event-id': 'ev-1', start }))).toBe(moved(words));
  });

  it('keeps the note of the agent', async () => {
    const row = await callRow(opsOf({ 'event-id': 'ev-1', start: '2027-01-13T16:00' }), { meetingNotes: { 'ev-1': 'Marc calls' } });
    expect(row).toBe(`| 15:30–16:00 | Draft | ${SUBJECT} (Marc calls): after your yes it moves to Wednesday 2027-01-13 16:00 in your calendar |`);
  });

  it('is never hidden by a block of the agent at the old time', async () => {
    const rows = [{ start: EVENT.start, end: EVENT.end, type: '**Call** pump test', text: 'moved' }];
    expect(await callRow(opsOf({ 'event-id': 'ev-1', start: '2027-01-13T16:00' }), { rows })).toBe(moved('Wednesday 2027-01-13 16:00'));
  });

  it.each([
    ['the same start', opsOf({ 'event-id': 'ev-1', start: '2027-01-12T15:30' })],
    ['the same day with no hour', opsOf({ 'event-id': 'ev-1', start: '2027-01-12' })],
    ['only a new subject', opsOf({ 'event-id': 'ev-1', subject: SUBJECT })],
    ['another draft', opsOf({ 'event-id': 'ev-2', start: '2027-01-13T16:00' })],
    ['no draft', opsOf({ start: '2027-01-13T16:00' })],
    ['a new draft', opsOf({ subject: SUBJECT, start: '2027-01-13T16:00' }, 'create-calendar-draft')],
    ['a start that is no time', opsOf({ 'event-id': 'ev-1', start: 'tomorrow' })],
    ['a day that no month has', opsOf({ 'event-id': 'ev-1', start: '2027-13-45T16:00' })],
    ['an ops file that is not good', '{ "calendar": 1 }'],
  ])('says nothing with %s', async (_why, ops) => {
    expect(await callRow(ops)).toBe(STAYS);
  });
});
