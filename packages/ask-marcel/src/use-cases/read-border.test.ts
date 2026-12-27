import { describe, expect, it } from 'bun:test';
import { createLoggerFake } from '../test-helpers/logger-fake.ts';
import { createTimedDisk } from '../test-helpers/timed-disk.ts';
import type { TimedDisk } from '../test-helpers/timed-disk.ts';
import type { ChangesSummary } from './changes.ts';
import { createChanges } from './changes.ts';
import { createDone } from './done.ts';
import type { StepError } from './ports/step-error.ts';
import type { Result } from '../domain/result.ts';
import { trimWriteLog } from './tidy-log.ts';

// After a small fetch, the cursor says only for mail, calendar, chats and tasks that all before it was read. The other sources
// were read up to the start of the last complete update. The steps are the real ones, on a small disk.

const [HOME, STORE] = ['work/.marcel', 'work/.marcel/store'];
const [COLLECT, STATE, WRITES] = [`${HOME}/collect.json`, `${HOME}/state.json`, `${HOME}/writes.jsonl`];
const [GROUP, CARD, EVENT] = ['Group inboxes/Finance/threads/budget/budget.md', 'Planner/Launch/Doing/Card.md', 'Calendar/2026-12-07/Offsite.md'];
// The last complete update, the small plan after it, and the plan after the next complete update.
const [REST, SMALL, LATER, NEXT] = ['2026-12-07T08:30:00.000Z', '2026-12-07T10:05:00.000Z', '2026-12-07T10:30:00.000Z', '2026-12-07T11:00:00.000Z'];
const BETWEEN = '2026-12-07T09:55:00.000Z';

const valueOf = <T>(result: Result<T, StepError>): T => {
  if (!result.ok) throw new Error(result.error.message);
  return result.value;
};

type World = {
  readonly write: (time: string, path: string, text: string) => void;
  readonly plan: (
    startedAt: string,
    fields?: object
  ) => Promise<{ readonly summary: ChangesSummary; readonly digest: string; readonly rows: ReadonlyArray<Readonly<Record<string, unknown>>> }>;
  readonly close: () => Promise<void>;
  readonly state: () => Readonly<Record<string, unknown>>;
  readonly files: TimedDisk['files'];
};

const newWorld = (): World => {
  const time = { now: REST };
  const clock = { now: () => new Date(time.now) };
  const { disk, put, files, store } = createTimedDisk(clock);
  const write = (when: string, path: string, text: string): void => put(path, text, Date.parse(when));
  const deps = { files, logger: createLoggerFake(), home: HOME, storeFolder: STORE, workspace: 'work' };
  const changes = createChanges({ ...deps, store, clock, plugins: [], accounted: [], marker: `${HOME}/store-sync.json`, computerZone: 'Europe/Paris' });
  const done = createDone({ ...deps, plugins: [], agentPlugins: [] });
  write('2026-12-01T08:00:00.000Z', `${STORE}/Mailbox/_meta/messages.jsonl`, '');
  return {
    write,
    files,
    plan: async (startedAt, fields = {}) => {
      time.now = startedAt;
      write(startedAt, COLLECT, JSON.stringify({ ok: true, startedAt, endedAt: startedAt, sources: [], agentPlugins: [], ...fields }));
      const summary = valueOf(await changes(COLLECT));
      const rows = (disk.get(summary.changesFile)?.text ?? '').split('\n').flatMap((line) => (line === '' ? [] : [JSON.parse(line) as Readonly<Record<string, unknown>>]));
      return { summary, rows, digest: disk.get(summary.digestFile)?.text ?? '' };
    },
    close: async () => {
      const run = `${HOME}/runs/${time.now.slice(0, 19).replaceAll(':', '-')}Z`;
      write(time.now, `${run}/moves.json`, '[]');
      valueOf(await done(COLLECT));
    },
    state: () => JSON.parse(disk.get(STATE)?.text ?? '{}') as Readonly<Record<string, unknown>>,
  };
};

// A closed plan at 08:30, and one at 10:05 that is a small one or a complete one.
const afterPlan = async (fields: object): Promise<World> => {
  const world = newWorld();
  await world.plan(REST);
  await world.close();
  world.write(BETWEEN, WRITES, '');
  await world.plan(SMALL, fields);
  await world.close();
  return world;
};
const small = { restAsOf: REST };

const groupNote = (lastPost: string): string => `---\nsubject: Budget\nlast_message: "${lastPost}"\n---\n\n# Budget\n`;
const card = (more = ''): string => `---\ntask_id: card-1\n${more}---\n\n# Card\n`;
const writeOf = (fields: object, at = BETWEEN): string => `${JSON.stringify({ at, ...fields })}\n`;

const newsAfter = async (fields: object, lastPost: string, damage = false): Promise<ReadonlyArray<unknown>> => {
  const world = await afterPlan(fields);
  if (damage) world.write(SMALL, STATE, JSON.stringify({ ...world.state(), restAsOf: 7 }));
  // The run folder with its row is deleted since: the owner was away.
  world.write(LATER, `${STORE}/${GROUP}`, groupNote(lastPost));
  const { rows } = await world.plan('2027-01-16T08:00:00.000Z');
  return rows.map(({ path }) => path);
};

const marksAfter = async (fields: object, line: string, path = CARD, text = card()): Promise<ReadonlyArray<unknown>> => {
  const world = await afterPlan(fields);
  world.write(BETWEEN, WRITES, line);
  // `tidy` runs at the end of each plan.
  valueOf(await trimWriteLog(world.files, HOME));
  world.write(LATER, `${STORE}/${path}`, text);
  const { rows } = await world.plan(NEXT);
  return rows.map(({ maybeOwn = 'no mark' }) => maybeOwn);
};

const words = (rest: string, since = '09:30'): string =>
  `\nTell the owner, in place of "nothing new": nothing new in mail, calendar, chats and tasks since ${since}. All the rest ${rest}.\n`;

const digestAfter = async (fields: object, startedAt = SMALL, profile = ''): Promise<string> => {
  const world = newWorld();
  await world.plan(REST);
  await world.close();
  world.write(REST, `${HOME}/memory/profile.md`, profile);
  const { summary, digest } = await world.plan(startedAt, fields);
  expect(summary.nothingNew).toBe(true);
  return digest;
};

describe('the state after a small plan', () => {
  it('keeps from when the other sources are, and forgets it after a complete one', async () => {
    const world = await afterPlan(small);
    expect(world.state()).toMatchObject({ cursor: SMALL, restAsOf: REST });

    await world.plan(NEXT);
    await world.close();
    expect(world.state()).toEqual({ cursor: NEXT, snapshot: 'state/messages-2026-12-07T11-00-00Z.jsonl' });
  });

  it('with a border that nobody can read keeps the earliest one', async () => {
    const world = await afterPlan({ restAsOf: 'soon' });

    expect(world.state()).toMatchObject({ restAsOf: '1970-01-01T00:00:00.000Z' });
  });
});

describe('a post in a group inbox, just before a small plan', () => {
  it('is news when the next complete update brings it, also when its row is gone', async () => {
    expect(await newsAfter(small, BETWEEN)).toEqual([GROUP]);
    expect(await newsAfter(small, REST)).toEqual([GROUP]);
  });

  it('is only written again when it is older than the last complete update, or when the plan was a complete one', async () => {
    expect(await newsAfter(small, '2026-12-07T08:29:59.999Z')).toEqual([]);
    expect(await newsAfter({}, BETWEEN)).toEqual([]);
  });

  it('is news when the border cannot be read, and a border after the cursor does not hide more than the cursor', async () => {
    expect(await newsAfter(small, '2026-12-01T08:00:00.000Z', true)).toEqual([GROUP]);
    expect(await newsAfter({ restAsOf: LATER }, SMALL)).toEqual([GROUP]);
  });
});

describe('a write of the owner before a small plan', () => {
  it('gives its Planner card the mark when the next complete update brings it', async () => {
    expect(await marksAfter(small, writeOf({ id: 'card-1' }))).toEqual([true]);
  });

  it('never hides a change: an earlier plan can have shown the write, and this can be the change of a colleague', async () => {
    expect(await marksAfter(small, writeOf({ path: CARD }))).toEqual([true]);
    expect(await marksAfter(small, writeOf({ id: 'card-1' }), CARD, card(`last_modified: "${BETWEEN}"\n`))).toEqual([true]);
    // A change long after the write is of somebody else.
    expect(await marksAfter(small, writeOf({ id: 'card-1' }), CARD, card(`last_modified: "${LATER}"\n`))).toEqual(['no mark']);
  });

  it('gives no mark for another item, for a write before the last complete update, or after a complete plan', async () => {
    expect(await marksAfter(small, writeOf({ id: 'card-2' }))).toEqual(['no mark']);
    expect(await marksAfter(small, writeOf({ id: 'card-1' }, REST))).toEqual(['no mark']);
    expect(await marksAfter({}, writeOf({ id: 'card-1' }))).toEqual(['no mark']);
  });

  it('gives no mark for a meeting, a chat and a task: the small fetch had read these', async () => {
    const paths = [EVENT, 'Chats/Budget/2026-12-07.md', 'To Do/Tasks/undated/Call.md'];
    for (const path of paths) expect(await marksAfter(small, writeOf({ path }), path, '# Offsite\n')).toEqual(['no mark']);
  });

  it('after the small plan still hides its own change', async () => {
    expect(await marksAfter(small, writeOf({ path: CARD }, '2026-12-07T10:10:00.000Z'))).toEqual([]);
  });
});

describe('a small plan with nothing new', () => {
  it('says from when the other sources are, in the zone of the owner', async () => {
    expect(await digestAfter({ restAsOf: '2026-12-07T08:45:00.000Z' })).toEndWith(words('is as of 09:45'));
    expect(await digestAfter({ restAsOf: '2026-12-07T08:45:00.000Z' }, SMALL, '- Time zone: Asia/Tokyo\n')).toEndWith(words('is as of 17:45', '17:30'));
  });

  it('names the day when it is another one, and says that the rest can be older when nobody knows its time', async () => {
    const night = '2026-12-07T23:30:00.000Z';
    expect(await digestAfter({ restAsOf: '2026-12-07T22:30:00.000Z' }, night)).toEndWith(words('is as of 2026-12-07 23:30', '2026-12-07 09:30'));
    expect(await digestAfter({ restAsOf: 'soon' })).toEndWith(words('can be older'));
  });

  it('says nothing more after a complete update, or with news', async () => {
    expect(await digestAfter({})).not.toContain('Tell the owner');
    const world = await afterPlan(small);
    world.write(LATER, `${STORE}/${EVENT}`, '# Offsite\n');
    const { digest } = await world.plan(NEXT, small);
    expect(digest).not.toContain('in place of "nothing new"');
  });
});
