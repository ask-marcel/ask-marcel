import { describe, expect, it } from 'bun:test';
import { createClockFake } from '../test-helpers/clock-fake.ts';
import { createFilesFake } from '../test-helpers/files-fake.ts';
import type { FilesFake } from '../test-helpers/files-fake.ts';
import { createLoggerFake } from '../test-helpers/logger-fake.ts';
import { createStoreFake } from '../test-helpers/store-fake.ts';
import { createChanges } from './changes.ts';
import { createDone } from './done.ts';
import type { StoreFile } from './ports/store.ts';

// Stories by chance: chats that fail alone or all together, runs that stop, scheduled runs that nobody continues, and a
// message in each minute of a collect. No message may be lost.
const [WORKSPACE, HOME, STORE] = ['work', 'work/.marcel', 'work/.marcel/store'];
const [INDEX, COLLECT] = [`${STORE}/Mailbox/_meta/messages.jsonl`, `${HOME}/collect.json`];
const CHATS = ['Garden', 'Roof', 'Cellar'];
const DAY = '2026-12-01';
const COLLECT_MINUTES = 10;
const [FIRST_COLLECT, RUNS] = [420, 12];

const at = (minute: number): string => new Date(Date.parse(DAY) + minute * 60_000).toISOString();
const pathOf = (chat: string): string => `Chats/${chat}/${DAY}.md`;

// A small generator with a seed: a story that fails can be told again.
const chanceOf = (seed: number): ((below: number) => number) => {
  let state = seed + 1;
  return (below) => {
    state = (state * 48_271) % 2_147_483_647;
    return state % below;
  };
};

type Message = { readonly chat: string; readonly minute: number; readonly id: string };
type Story = { readonly sent: ReadonlyArray<Message>; readonly chance: (below: number) => number };

const storyOf = (seed: number): Story => {
  const chance = chanceOf(seed);
  const sent = Array.from({ length: 40 }, (_, index) => ({ chat: CHATS[chance(CHATS.length)] ?? '', minute: FIRST_COLLECT + chance(RUNS * 30), id: `m${index}` }));
  return {
    sent: sent.toSorted((one, other) => one.minute - other.minute),
    chance,
  };
};

const noteOf = (chat: string, messages: ReadonlyArray<Message>): string =>
  [`# ${chat}, ${DAY}`, ...messages.flatMap(({ id, minute }) => ['', `### ${at(minute).slice(11, 16)} · Sam Lee`, '', `message_id \`${id}\``, '', `Text ${id}`])].join('\n');

// What the agent reads, by the words of the digest alone.
const readIn = (digest: string, since: string, chat: string, messages: ReadonlyArray<Message>): ReadonlyArray<Message> => {
  const line = digest.split('\n').find((one) => one.includes(pathOf(chat)));
  const gap = /Read their messages after (\S+) in/.exec(digest)?.[1];
  const afterGap = gap === undefined ? [] : messages.filter(({ minute }) => at(minute + 1) > gap);
  if (line === undefined) return afterGap;
  if (line.includes('Messages: all')) return messages;
  if (line.includes('Messages: none')) return afterGap;
  const first = messages.findIndex(({ id }) => line.includes(`\`${id}\``));
  return [...afterGap, ...(first === -1 ? messages.filter(({ minute }) => at(minute) > since) : messages.slice(first))];
};

type Disk = { readonly files: FilesFake; readonly notes: Map<string, string>; readonly runs: StoreFile[]; readonly stored: Map<string, ReadonlyArray<Message>> };

// One update of the store. A chat that fails keeps its messages for a later update.
const update = async ({ files, notes, runs, stored }: Disk, { sent, chance }: Story, start: number): Promise<void> => {
  const readAt = start + chance(COLLECT_MINUTES);
  const isAllFailed = chance(5) === 0;
  const read = isAllFailed ? [] : CHATS.filter(() => chance(3) > 0);
  const folder = `${STORE}/_runs/${at(start).replaceAll(':', '-')}`;
  const rows: string[] = [];
  for (const chat of read) {
    const now = sent.filter((one) => one.chat === chat && one.minute < readAt);
    const before = stored.get(chat) ?? [];
    if (now.length <= before.length) {
      continue;
    }

    stored.set(chat, now);
    notes.set(pathOf(chat), at(readAt));
    await files.writeText(`${STORE}/${pathOf(chat)}`, noteOf(chat, now));
    rows.push(JSON.stringify({ source_kind: 'chats', path: pathOf(chat), new_message_ids: now.filter((one) => !before.includes(one)).map(({ id }) => id) }));
  }
  if (rows.length > 0) {
    await files.writeText(`${folder}/changes.jsonl`, rows.join('\n'));
    runs.push({ path: `${at(start).replaceAll(':', '-')}/changes.jsonl`, modifiedAt: at(readAt) });
  }
  if (isAllFailed)
    await files.writeText(
      `${folder}/problems.jsonl`,
      JSON.stringify({ version: 1, source_kind: 'chats', source: 'Chats', list: 'failed', item: 'Chats', message: 'failed at listChats: transient: timeout' })
    );
  await files.writeText(`${STORE}/.last-update.json`, JSON.stringify({ at: at(start) }));
};

// One run on the store: the ids that its agent read, or none when it stopped before its close.
const runOn = async ({ files, notes, runs, stored }: Disk, start: number, isStopped: boolean): Promise<ReadonlyArray<string>> => {
  const [startedAt, endedAt] = [at(start), at(start + COLLECT_MINUTES)];
  await files.writeText(COLLECT, JSON.stringify({ ok: true, startedAt, endedAt, sources: [], agentPlugins: [] }));
  const state = await files.readText(`${HOME}/state.json`);
  const { snapshot } = JSON.parse(state.ok ? state.value : '{}') as {
    readonly snapshot: string;
  };
  const listed = [...notes].map(([path, modifiedAt]) => ({ path, modifiedAt }));
  const store = createStoreFake({ indexes: { [INDEX]: [], [`${HOME}/${snapshot}`]: [] }, files: listed, outputs: { [`${STORE}/_runs`]: runs } });
  const places = { files, logger: createLoggerFake(), home: HOME, workspace: WORKSPACE, storeFolder: STORE, plugins: [] };
  const result = await createChanges({ ...places, store, clock: createClockFake(endedAt, 0), accounted: [], marker: `${HOME}/store-sync.json` })(COLLECT);
  if (!result.ok) throw new Error(result.error.message);
  if (isStopped) return [];
  expect(await createDone({ ...places, agentPlugins: [] })(COLLECT)).toMatchObject({ ok: true });
  const digest = files.written[result.value.digestFile] ?? '';
  return CHATS.flatMap((chat) => readIn(digest, result.value.since, chat, stored.get(chat) ?? []).map(({ id }) => id));
};

const lostIn = async (seed: number): Promise<ReadonlyArray<string>> => {
  const story = storyOf(seed);
  const files = createFilesFake({ texts: { [INDEX]: '', [`${HOME}/state.json`]: JSON.stringify({ cursor: at(400), snapshot: 'state/messages-2026-12-01T06-30-00Z.jsonl' }) } });
  const disk: Disk = { files, notes: new Map(), runs: [], stored: new Map() };
  const read = new Set<string>();
  for (let run = 0; run < RUNS; run++) {
    const start = FIRST_COLLECT + run * 30;
    await update(disk, story, start);
    const ids = await runOn(disk, start, story.chance(4) === 0);
    for (const id of ids) read.add(id);
    // A scheduled run that the owner did not continue stays in this record.
    await files.writeText(`${HOME}/pending-run.json`, story.chance(3) === 0 ? JSON.stringify({ run: at(start).replaceAll(':', '-').replace('.000Z', 'Z') }) : '{}');
  }
  const last = FIRST_COLLECT + RUNS * 30;
  // At the end each chat works, and a run closes.
  await update(disk, { ...story, chance: (below) => below - 1 }, last);
  const lastIds = await runOn(disk, last, false);
  for (const id of lastIds) read.add(id);
  return story.sent.filter(({ id }) => !read.has(id)).map(({ id }) => `story ${seed}: ${id}`);
};

describe('sixty stories by chance', () => {
  it('lose no chat message', async () => {
    const lost: string[] = [];
    for (let seed = 1; seed <= 60; seed++) lost.push(...(await lostIn(seed)));

    expect(lost).toEqual([]);
  }, 60_000);
});
