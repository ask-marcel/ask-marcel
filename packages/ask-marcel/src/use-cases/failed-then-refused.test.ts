import { describe, expect, it } from 'bun:test';
import { failedLines, withFailedSources } from '../domain/failed-source.ts';
import { createFilesFake } from '../test-helpers/files-fake.ts';
import type { FilesFake } from '../test-helpers/files-fake.ts';
import { failedSources, keepTold } from './failed-sources.ts';
import type { FolderEntry } from './ports/files.ts';

// The rows have the form of ask-marcel-office-sync 0.3.0 and of the version after it.
const [HOME, STORE] = ['work/.marcel', 'work/.marcel/store'];
const TIMES = ['2026-12-01T07:00:00.000Z', '2026-12-01T08:00:00.000Z', '2026-12-01T09:00:00.000Z'] as const;
const START: Readonly<Record<string, string>> = { chats: 'its messages could not be read', team: 'its posts could not be listed' };

type List = 'failed' | 'given-up' | 'no-access';
const row = (kind: string, source: string, item: string, list: List): string => {
  const message = list === 'no-access' ? 'no access' : `${START[kind]}: TooManyRequests: over the limit`;
  return JSON.stringify({
    version: 1,
    source_kind: kind,
    source,
    list,
    place: list === 'no-access' ? item : null,
    day: null,
    item,
    kind: 'unknown',
    message,
    message_id: null,
    url: null,
  });
};
const chat = (item: string, list: List): string => row('chats', 'Chats', item, list);
const channel = (item: string, list: List): string => row('team', 'Garden', item, list);

const folder = (name: string): FolderEntry => ({ name, isFolder: true, modifiedAt: TIMES[0] });
const stampOf = (at: string): string => at.replaceAll(':', '-');

// The state as the version before this one wrote it.
const byOlderProgram = async (files: FilesFake): Promise<void> => {
  const path = `${HOME}/failed-sources.json`;
  const state = JSON.parse(files.written[path] ?? '{}') as object;
  await files.writeText(path, JSON.stringify({ ...state, asksAgain: undefined }));
};

// A store with a chat source and a team, and its updates one after the other. The plan names what each one gives.
const newStore = (chats: ReadonlyArray<string>, channels: ReadonlyArray<string>): FilesFake => {
  const kept = (kind: string, name: string, list: string, parts: ReadonlyArray<string>): string =>
    JSON.stringify({ version: 1, source: { kind, id: 'x', name }, [list]: Object.fromEntries(parts.map((part) => [part, { name: part }])) });
  return createFilesFake({
    entries: { [STORE]: [folder('_runs'), folder('Chats'), folder('Teams')], [`${STORE}/Teams`]: [folder('Garden')], [`${STORE}/_runs`]: TIMES.map((at) => folder(stampOf(at))) },
    texts: {
      [`${STORE}/Chats/.sync-state.json`]: kept('chats', 'Chats', 'chats', chats),
      [`${STORE}/Teams/Garden/.sync-state.json`]: kept('team', 'Garden', 'channels', channels),
    },
  });
};

type Told = { readonly lines: ReadonlyArray<string>; readonly again: ReadonlyArray<string> };
const update = async (files: FilesFake, at: string, rows: ReadonlyArray<string>): Promise<Told> => {
  await files.writeText(`${STORE}/.last-update.json`, JSON.stringify({ at }));
  if (rows.length > 0) await files.writeText(`${STORE}/_runs/${stampOf(at)}/problems.jsonl`, rows.join('\n'));
  const state = await failedSources(files, HOME, STORE, { startedAt: at, cursor: TIMES[0] });
  if (state === undefined) throw new Error('no state');
  await keepTold(files, HOME, state, new Date(at));
  const digest = withFailedSources('# T\n\nend', state, new Date(at), true);
  return { lines: failedLines(state, 'UTC'), again: digest.split('\n').filter((line) => line.includes('any more')) };
};

const againAfter = async (
  first: ReadonlyArray<string>,
  next: ReadonlyArray<string>,
  chats = ['Budget', 'Lunch'],
  channels = ['General', 'Tools']
): Promise<ReadonlyArray<string>> => {
  const files = newStore(chats, channels);
  await update(files, TIMES[0], first);
  const { again } = await update(files, TIMES[1], next);
  return again;
};

describe('a chat or channel that failed and then refuses the owner', () => {
  it('does not "work again"', async () => {
    expect(await againAfter([chat('Budget', 'failed')], [chat('Budget', 'no-access')])).toEqual([]);
    expect(await againAfter([channel('General', 'failed')], [channel('General', 'no-access')])).toEqual([]);
  });

  it('says nothing of another one, nor of a file in it that refuses the owner', async () => {
    const file = JSON.stringify({ ...(JSON.parse(chat('Budget', 'no-access')) as object), item: 'plan.xlsx', day: '2026-12-01' });

    expect(await againAfter([chat('Budget', 'failed')], [chat('Lunch', 'no-access')])).toEqual(['- Chats, chat Budget does not fail any more.']);
    expect(await againAfter([chat('Budget', 'failed')], [file])).toEqual(['- Chats, chat Budget does not fail any more.']);
  });

  it('does not hide that the whole source works again, unless each part of it refuses the owner', async () => {
    const all = [channel('General', 'failed'), channel('Tools', 'failed')];

    expect(await againAfter(all, [channel('General', 'no-access')])).toEqual(['- Garden does not fail any more.']);
    expect(await againAfter(all, [channel('General', 'no-access'), channel('Tools', 'no-access')])).toEqual([]);
    expect(await againAfter([channel('General', 'failed')], [channel('General', 'no-access')], ['Budget'], ['General'])).toEqual([]);
  });

  it('does not hide a source with no known part', async () => {
    const whole = JSON.stringify({ version: 1, source_kind: 'team', source: 'Garden', list: 'failed', item: 'Garden', message: 'failed at sync: TooManyRequests' });

    expect(await againAfter([whole], [channel('General', 'no-access')], ['Budget'], [])).toEqual(['- Garden does not fail any more.']);
  });
});

// The store as 0.3.0 leaves it: the chat was given up in the first update, and the change file of the second one has these rows.
const readBetween = async (rows: ReadonlyArray<string>, state?: string, from: string = TIMES[1]): Promise<ReadonlyArray<string>> => {
  const files = newStore(['Budget', 'Lunch'], ['General']);
  if (state !== undefined) await files.writeText(`${STORE}/Chats/.sync-state.json`, state);
  await update(files, TIMES[0], [chat('Budget', 'given-up')]);
  await files.writeText(`${STORE}/_runs/${stampOf(from)}/changes.jsonl`, rows.join('\n'));
  await update(files, TIMES[1], []);
  await byOlderProgram(files);
  const { lines } = await update(files, TIMES[2], [chat('Budget', 'failed')]);
  return lines;
};
const change = (id: string, kind = 'updated', source = 'chats'): string => JSON.stringify({ source_kind: source, kind, chat_id: id });

describe('a chat that ask-marcel-office-sync 0.3.0 gave up, and that the next version cannot read', () => {
  const REASON = 'Reason: Microsoft is busy. Ask Marcel tries again by itself.';

  it('failed earlier than the first update that names it again', async () => {
    const files = newStore(['Budget', 'Lunch'], ['General', 'Tools']);
    await update(files, TIMES[0], [chat('Budget', 'given-up')]);
    await update(files, TIMES[1], []);
    await byOlderProgram(files);
    const { lines } = await update(files, TIMES[2], [chat('Budget', 'failed'), chat('Lunch', 'failed'), channel('General', 'failed')]);

    // All chats failed for one reason, so they have one line.
    expect(lines).toEqual([
      `- **Not updated: Chats**, since 2026-12-01 09:00 or earlier. ${REASON}`,
      `- **Not updated: Garden, channel General**, since 2026-12-01 09:00. ${REASON}`,
    ]);
  });

  it('is told alone in the same way, and the chat beside it is not', async () => {
    const files = newStore(['Budget', 'Lunch', 'Garden'], ['General']);
    await update(files, TIMES[0], [chat('Budget', 'given-up')]);
    await update(files, TIMES[1], []);
    await byOlderProgram(files);
    const { lines } = await update(files, TIMES[2], [chat('Budget', 'failed'), chat('Lunch', 'failed')]);

    expect(lines).toEqual([
      `- **Not updated: Chats, chat Budget**, since 2026-12-01 09:00 or earlier. ${REASON}`,
      `- **Not updated: Chats, chat Lunch**, since 2026-12-01 09:00. ${REASON}`,
    ]);
  });

  const EARLIER = [`- **Not updated: Chats, chat Budget**, since 2026-12-01 09:00 or earlier. ${REASON}`];
  const EXACT = [`- **Not updated: Chats, chat Budget**, since 2026-12-01 09:00. ${REASON}`];

  it('failed at the exact time when a later change file has a message of it', async () => {
    expect(await readBetween([change('Budget')])).toEqual(EXACT);
    expect(await readBetween([change('Lunch'), change('Budget', 'added')])).toEqual(EXACT);
  });

  it('failed earlier when no later row proves a read of it', async () => {
    expect(await readBetween([change('Lunch')])).toEqual(EARLIER);
    expect(await readBetween([change('Budget', 'pruned')])).toEqual(EARLIER);
    expect(await readBetween([change('Budget', 'updated', 'team')])).toEqual(EARLIER);
    expect(await readBetween([change('Budget')], undefined, TIMES[0])).toEqual(EARLIER);
  });

  it('failed earlier when the program cannot tell which chat the later row is of', async () => {
    const twoOfOneName = JSON.stringify({ chats: { a: { name: 'Budget' }, b: { name: ' Budget\n' }, c: { name: 'Lunch' } } });

    expect(await readBetween([change('a')], twoOfOneName)).toEqual(EARLIER);
    expect(await readBetween([change('a'), change('b')], twoOfOneName)).toEqual(EXACT);
    expect(await readBetween([change('Budget')], 'damaged')).toEqual(EARLIER);
  });

  it('has its change files read only when an update gave up a part', async () => {
    const files = newStore(['Budget', 'Lunch'], ['General']);
    const read: string[] = [];
    const watched: FilesFake = {
      ...files,
      readText: async (path) => {
        if (path.endsWith('changes.jsonl')) read.push(path);
        return files.readText(path);
      },
    };
    await update(watched, TIMES[0], [chat('Budget', 'failed')]);
    expect(read).toEqual([]);
    await update(watched, TIMES[1], [chat('Budget', 'given-up')]);
    await update(watched, TIMES[2], [chat('Budget', 'failed')]);
    expect(read).toEqual([TIMES[1], TIMES[2]].map((at) => `${STORE}/_runs/${stampOf(at)}/changes.jsonl`));
  });

  it('failed at the exact time when it worked in an update of the next version before', async () => {
    const files = newStore(['Budget', 'Lunch'], ['General']);
    await update(files, TIMES[0], [chat('Budget', 'given-up')]);
    await update(files, TIMES[1], []);
    const { lines } = await update(files, TIMES[2], [chat('Budget', 'failed')]);

    expect(lines).toEqual([`- **Not updated: Chats, chat Budget**, since 2026-12-01 09:00. ${REASON}`]);
  });

  it('failed earlier when the last update that the program saw gave it up', async () => {
    const files = newStore(['Budget', 'Lunch'], ['General']);
    await update(files, TIMES[1], [chat('Budget', 'given-up')]);
    const { lines } = await update(files, TIMES[2], [chat('Budget', 'failed')]);

    expect(lines).toEqual([`- **Not updated: Chats, chat Budget**, since 2026-12-01 09:00 or earlier. ${REASON}`]);
  });

  it('keeps the exact time of a failure that the program saw from its start', async () => {
    const files = newStore(['Budget', 'Lunch'], ['General']);
    await update(files, TIMES[0], []);
    await update(files, TIMES[1], [chat('Budget', 'failed')]);
    const { lines } = await update(files, TIMES[2], [chat('Budget', 'failed'), chat('Lunch', 'given-up')]);

    expect(lines).toEqual([`- **Not updated: Chats, chat Budget**, since 2026-12-01 08:00. ${REASON}`]);
  });

  it('changes no time of a source that failed before, and the old problem files are read only for a new failure', async () => {
    const files = newStore(['Budget', 'Lunch'], ['General', 'Tools']);
    const listed: string[] = [];
    const watched: FilesFake = {
      ...files,
      listEntries: async (path) => {
        if (path.endsWith('_runs')) listed.push(path);
        return files.listEntries(path);
      },
    };
    const whole = JSON.stringify({ version: 1, source_kind: 'chats', source: 'Chats', list: 'failed', item: 'Chats', message: 'failed at sync: TooManyRequests' });
    await update(watched, TIMES[0], []);
    await update(watched, TIMES[1], [whole]);
    const { lines } = await update(watched, TIMES[2], [whole, chat('Lunch', 'given-up'), channel('General', 'failed')]);

    expect(lines[0]).toBe(`- **Not updated: Chats**, since 2026-12-01 08:00. ${REASON}`);
    expect(listed).toHaveLength(2);
    await update(watched, '2026-12-01T10:00:00.000Z', [whole, channel('General', 'failed')]);
    expect(listed).toHaveLength(2);
  });
});

// The state files of the team that are read.
const reading = (files: FilesFake): { readonly watched: FilesFake; readonly read: ReadonlyArray<string> } => {
  const read: string[] = [];
  const readText: FilesFake['readText'] = async (path) => {
    if (path.endsWith('Garden/.sync-state.json')) read.push(path);
    return files.readText(path);
  };
  return { watched: { ...files, readText }, read };
};

describe('the state files of the store', () => {
  it('are read while a source fails and in the update after it, and in no other one', async () => {
    const { watched, read } = reading(newStore(['Budget', 'Lunch'], ['General']));
    await update(watched, TIMES[0], []);
    expect(read).toEqual([]);

    const first = await update(watched, TIMES[1], [channel('General', 'failed')]);
    const second = await update(watched, TIMES[2], [channel('General', 'failed')]);

    // The team has one channel, so its line names the team, each time.
    expect([first.lines, second.lines].map(([line]) => line?.startsWith('- **Not updated: Garden**'))).toEqual([true, true]);
    expect(read).toHaveLength(2);
  });
});
