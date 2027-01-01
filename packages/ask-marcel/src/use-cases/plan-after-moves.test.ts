import { expect, it } from 'bun:test';
import type { IndexedMessage } from '../domain/message-index.ts';
import { runStamp } from '../domain/run-stamp.ts';
import { createClockFake } from '../test-helpers/clock-fake.ts';
import { createFilesFake } from '../test-helpers/files-fake.ts';
import { createLoggerFake } from '../test-helpers/logger-fake.ts';
import { createStoreFake } from '../test-helpers/store-fake.ts';
import { createPlan } from './plan.ts';

// The plan is made again after `write apply`. A background update can come between them, so the copy has the mail in its old folder or
// in its new one. Neither may stop the plan: it would stay "proposed" for a mail that moved.
const NOW = '2027-01-12T01:00:00.000Z';
const [WORKSPACE, HOME, STORE] = ['work', 'work/.marcel', 'work/.marcel/store'];
const [COLLECT, TEXT, PLAN] = [`${HOME}/collect.json`, `${HOME}/plan-text.json`, `${WORKSPACE}/ask-marcel-plan-2027-01-11.md`];
const RUN = `${HOME}/runs/${runStamp(new Date(NOW))}`;
const BATCH = '2027-01-12T01-30-00Z';
const THREAD = 'Mailbox/2.md';
const RULES = '# Folder rules\n\n## Folders\n\n| Folder | Role | Name |\n|---|---|---|\n| Inbox | inbox | x |\n| To do | own-action | x |\n| Archive | archive | x |\n';
const MOVE = { thread: THREAD, from: 'To do', folder: 'Archive', summary: 'News, closed' };
const NO_ANSWER = { reason: null, runId: null, writtenAt: null, changes: [], logged: false, undo: null, before: [null], why: 'a reason' };
const MAIL = { thread: THREAD, from: 'To do', last: NOW, messages: [{ id: 'AAMk-a', key: '<a@mail>' }] };

type Made = { readonly ok: boolean; readonly title: string | undefined; readonly proposed: ReadonlyArray<string> };
const planWith = async (state: string, folder: string): Promise<Made> => {
  const line = { ...NO_ANSWER, ...MAIL, n: 1, kind: 'move', options: { to: 'Archive' }, title: 'News', state };
  const texts = {
    [COLLECT]: JSON.stringify({ ok: true, startedAt: NOW, endedAt: NOW, agentPlugins: [], sources: [] }),
    [TEXT]: JSON.stringify({ cleanUp: { moves: [], stay: [], otherMoves: [MOVE] } }),
    [`${HOME}/memory/folder-rules.md`]: RULES,
    [`${HOME}/writes/${BATCH}.json`]: JSON.stringify({ version: 1, id: BATCH, run: RUN, collectStartedAt: NOW, collectedAt: NOW, apply: null, lines: [line] }),
  };
  const entries = { [`${HOME}/writes`]: [{ name: `${BATCH}.json`, isFolder: false, modifiedAt: NOW }] };
  const files = createFilesFake({ folders: { [WORKSPACE]: [] }, texts, entries });
  const message: IndexedMessage = {
    key: '<a@mail>',
    messageId: 'AAMk-a',
    utc: NOW,
    direction: 'received',
    from: 'kim@example.com',
    subject: 'News',
    folder,
    flag: '',
    categories: [],
    importance: 'normal',
    note: THREAD,
    to: [],
    position: '1/1',
  };
  const reader = createStoreFake({ indexes: { [`${STORE}/Mailbox/_meta/messages.jsonl`]: [message] } });
  const places = { workspace: WORKSPACE, home: HOME, store: STORE, version: '1.4.2', computerZone: 'UTC' };
  const made = await createPlan({ files, reader, clock: createClockFake(NOW, 0), logger: createLoggerFake(), ...places })(COLLECT, TEXT);
  const list = JSON.parse(files.written[`${RUN}/moves.json`] ?? '{"moves":[]}') as { readonly moves: ReadonlyArray<{ readonly thread: string }> };
  const title = (files.written[PLAN] ?? '').split('\n').find((one) => one.startsWith('## Mail clean-up'));
  return { ok: made.ok, title, proposed: list.moves.map(({ thread }) => thread) };
};

it.each(['To do', 'Archive'])('a move that is done: the plan says it, and no later batch proposes it again. The copy has the mail in "%s"', async (folder) => {
  expect(await planWith('done', folder)).toEqual({ ok: true, title: '## Mail clean-up (done 01:00)', proposed: [] });
});

it('after an undo, or with a move that was not done, a mail that is in its old folder can be proposed again, and the other one stops nothing', async () => {
  const title = '## Mail clean-up (0 of 1 moves done 01:00)';

  for (const state of ['undone', 'left-out', 'unknown']) {
    expect(await planWith(state, 'To do')).toEqual({ ok: true, title, proposed: [THREAD] });
    expect(await planWith(state, 'Archive')).toEqual({ ok: true, title, proposed: [] });
  }
});

it('before the answer of the owner, a mail that is not in its folder stops the plan, as before', async () => {
  expect(await planWith('planned', 'Archive')).toEqual({ ok: false, title: undefined, proposed: [] });
});
