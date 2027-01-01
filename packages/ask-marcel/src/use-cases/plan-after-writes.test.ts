import { expect, it } from 'bun:test';
import { runStamp } from '../domain/run-stamp.ts';
import { createClockFake } from '../test-helpers/clock-fake.ts';
import { createFilesFake } from '../test-helpers/files-fake.ts';
import { createLoggerFake } from '../test-helpers/logger-fake.ts';
import { createStoreFake } from '../test-helpers/store-fake.ts';
import { createPlan } from './plan.ts';

// The plan is made again after `write apply`: it says what was done, and no more "proposed".
// Tuesday 2027-01-12, 09:00 in Shanghai. The draft stands from 15:30 to 16:00, and the run moves it one day.
const NOW = '2027-01-12T01:00:00.000Z';
const [WORKSPACE, HOME, STORE] = ['work', 'work/.marcel', 'work/.marcel/store'];
const [COLLECT, TEXT, PLAN] = [`${HOME}/collect.json`, `${HOME}/plan-text.json`, `${WORKSPACE}/ask-marcel-plan-2027-01-11.md`];
const RUN = `${HOME}/runs/${runStamp(new Date(NOW))}`;
const BATCH = '2027-01-12T01-30-00Z';
const SUBJECT = '[DRAFT] Call: pump test';
const EVENT = { event_id: 'ev-1', start: '2027-01-12T07:30:00Z', end: '2027-01-12T08:00:00Z', subject: SUBJECT, my_response: 'organizer', cancelled: false };
const OPTIONS = { 'event-id': 'ev-1', start: '2027-01-13T16:00' };
const OPS = { calendar: [{ why: 'The call moved', command: 'update-calendar-draft', options: OPTIONS }] };

const NO_ANSWER = { reason: null, runId: null, writtenAt: null, changes: [], logged: false, undo: null, before: [null], why: 'a reason' };
const draftLine = (state: string): object => ({ ...NO_ANSWER, n: 1, kind: 'calendar', command: 'update-calendar-draft', options: OPTIONS, title: SUBJECT, state });
const moveLine = (n: number, state: string): object => ({
  ...NO_ANSWER,
  n,
  kind: 'move',
  options: { to: 'Archive' },
  title: 'News',
  state,
  thread: `Mailbox/${n}.md`,
  from: 'Inbox',
  last: NOW,
  messages: [{ id: 'AAMk-a', key: '<a@mail>' }],
});
const batchOf = (lines: ReadonlyArray<object>, run = RUN): string => JSON.stringify({ version: 1, id: BATCH, run, collectStartedAt: NOW, collectedAt: NOW, apply: null, lines });

const RULES = '# Folder rules\n\n## Folders\n\n| Folder | Role | Name |\n|---|---|---|\n| Inbox | inbox | x |\n| Archive | archive | x |\n';
const moveIn = (n: number): object => ({ thread: `Mailbox/${n}.md`, folder: 'Archive', summary: 'News, closed' });
const planWith = async (batch: string, moves = [moveIn(2), moveIn(3)]): Promise<ReadonlyArray<string>> => {
  const texts = {
    [COLLECT]: JSON.stringify({ ok: true, startedAt: NOW, endedAt: NOW, agentPlugins: [], sources: [] }),
    [TEXT]: JSON.stringify({ cleanUp: { moves, stay: [], otherMoves: [] } }),
    [`${HOME}/memory/folder-rules.md`]: RULES,
    [`${HOME}/memory/profile.md`]: '- Time zone: Asia/Shanghai\n',
    [`${STORE}/Calendar/_agenda.jsonl`]: JSON.stringify(EVENT),
    [`${RUN}/writes/calls/ops.json`]: JSON.stringify(OPS),
    [`${HOME}/writes/${BATCH}.json`]: batch,
  };
  const entries = {
    [`${RUN}/writes`]: [{ name: 'calls', isFolder: true, modifiedAt: NOW }],
    [`${HOME}/writes`]: [{ name: `${BATCH}.json`, isFolder: false, modifiedAt: NOW }],
  };
  const files = createFilesFake({ folders: { [WORKSPACE]: [] }, texts, entries });
  const places = { workspace: WORKSPACE, home: HOME, store: STORE, version: '1.4.2', computerZone: 'Europe/Paris' };
  await createPlan({
    files,
    reader: createStoreFake({ indexes: { [`${STORE}/Mailbox/_meta/messages.jsonl`]: [] } }),
    clock: createClockFake(NOW, 0),
    logger: createLoggerFake(),
    ...places,
  })(COLLECT, TEXT);
  return (files.written[PLAN] ?? '').split('\n').filter((line) => line.startsWith('## Mail clean-up') || line.includes(SUBJECT));
};
const draftRow = (words: string): string => `| 15:30–16:00 | Draft | ${SUBJECT}${words} |`;
const ASKS = ': this run asks to change its time, see the list of changes';

it('with no answer yet, or with the batch of another run, or one that cannot be read, it says what the run proposes', async () => {
  const proposed = [draftRow(ASKS), '## Mail clean-up (proposed 09:00)'];

  for (const batch of [batchOf([draftLine('planned'), moveLine(2, 'planned')]), batchOf([draftLine('done'), moveLine(2, 'done')], `${HOME}/runs/2027-01-11T01-00-00Z`), '{'])
    expect(await planWith(batch, [])).toEqual(proposed);
});

it('after the batch, it says what was done', async () => {
  const done = batchOf([draftLine('done'), moveLine(2, 'done'), moveLine(3, 'done')]);
  const inPart = batchOf([draftLine('failed'), moveLine(2, 'done'), moveLine(3, 'stayed')]);
  const unsure = batchOf([draftLine('unknown'), moveLine(2, 'failed')]);

  expect(await planWith(done)).toEqual([draftRow(': this run changed its time, see your calendar'), '## Mail clean-up (done 09:00)']);
  expect(await planWith(inPart)).toEqual([draftRow(''), '## Mail clean-up (1 of 2 moves done 09:00)']);
  expect(await planWith(unsure, [moveIn(2)])).toEqual([draftRow(': this run asked to change its time, look at it in your calendar'), '## Mail clean-up (0 of 1 moves done 09:00)']);
});

const titleOf = async (lines: ReadonlyArray<object>, moves: object[]): Promise<string | undefined> => {
  const shown = await planWith(batchOf([draftLine('done'), ...lines]), moves);
  return shown.at(-1);
};

it('a move that the owner took back, and that is no more in the text, does not count. One that is done, or that nobody knows, counts always', async () => {
  expect(await titleOf([moveLine(2, 'undone')], [])).toBe('## Mail clean-up (proposed 09:00)');
  expect(await titleOf([moveLine(2, 'done'), moveLine(3, 'undone')], [moveIn(2)])).toBe('## Mail clean-up (done 09:00)');
  expect(await titleOf([moveLine(2, 'done'), moveLine(3, 'undone')], [moveIn(2), moveIn(3)])).toBe('## Mail clean-up (1 of 2 moves done 09:00)');
  expect(await titleOf([moveLine(2, 'done'), moveLine(3, 'unknown')], [])).toBe('## Mail clean-up (1 of 2 moves done 09:00)');
});
