import { describe, expect, it } from 'bun:test';
import type { ChangesSummary } from './changes.ts';
import { createChanges } from './changes.ts';
import { createClockFake } from '../test-helpers/clock-fake.ts';
import { createFilesFake } from '../test-helpers/files-fake.ts';
import type { FilesFake } from '../test-helpers/files-fake.ts';
import { createLoggerFake } from '../test-helpers/logger-fake.ts';
import { createStoreFake } from '../test-helpers/store-fake.ts';
import { LATER } from '../test-helpers/week-world.ts';
import { createDone } from './done.ts';
import { createPlan } from './plan.ts';

const [WORKSPACE, HOME, STORE] = ['work', 'work/.marcel', 'work/.marcel/store'];
const [COLLECT, STATE, INDEX, TEXT] = [`${HOME}/collect.json`, `${HOME}/state.json`, `${STORE}/Mailbox/_meta/messages.jsonl`, `${HOME}/text.json`];
const SNAPSHOT = 'state/messages-2026-12-01T06-00-00Z.jsonl';
const FILE = `${HOME}/waiting-mail.json`;
const at = (hour: number, day = 1): string => new Date(Date.UTC(2026, 11, day, hour, 0, 0, 123)).toISOString();

// The rows as ask-marcel-office-sync 0.8.1 writes them (`docs/problems-file.md` there).
const row = (item: string, message: string, more: Readonly<Record<string, unknown>> = {}): string =>
  JSON.stringify({ version: 1, source_kind: 'mailbox', source: 'Mailbox', list: 'failed', place: null, day: null, item, kind: 'unknown', message, ...more });
const slow = (subject: string, read: number, more: Readonly<Record<string, unknown>> = {}): string =>
  row(`thread ${subject}`, `${read} of 275 messages are read`, { waits: 'conversation', subject, read, total: 275, ...more });
const left = (count: number, what: string, more: Readonly<Record<string, unknown>> = {}): string =>
  row(`${count} ${what}`, 'not read yet', { waits: 'not-read', count, what, ...more });
const SOURCES = [
  { source: 'ask-marcel-office-sync', status: 'done', seconds: 1 },
  { source: 'commits', status: 'done', seconds: 1 },
];
// The items of a plan that is long enough for a first page.
const LONG_LIST = JSON.stringify({ nextId: 9999, items: LATER });
const PUMPS = { source_kind: 'group', source: 'Pumps' };

const lineOf = (name: string, read: number): string =>
  `- **Not complete in your copy: the conversation "${name}".** It is too large for one update: ${read} of its 275 messages are read. Each update goes on with it, and new mail comes first. Until then, read it in Outlook.`;
const leftLine = (what: string): string =>
  `- **Not in your copy yet: ${what}.** New mail in ${what.startsWith('1 ') ? 'it' : 'them'} can be missing here, unless a line says that I looked there live. The next update goes on.`;

type World = {
  readonly files: FilesFake;
  // An update at this time, with these problems. `isSmall`: it asks for the mailbox and not for the groups.
  readonly update: (time: string, rows?: ReadonlyArray<string>, isSmall?: boolean) => Promise<void>;
  readonly changes: (time: string, restAsOf?: string) => Promise<{ readonly summary: ChangesSummary; readonly digest: string }>;
  readonly plan: (time: string) => Promise<ReadonlyArray<string>>;
  // The line of the sources in the last plan.
  readonly sources: () => string | undefined;
  readonly done: (time: string) => Promise<void>;
};

const newWorld = (): World => {
  const state = JSON.stringify({ cursor: at(6), snapshot: SNAPSHOT });
  const files = createFilesFake({ folders: { [WORKSPACE]: [] }, texts: { [TEXT]: '{}', [INDEX]: '', [STATE]: state } });
  const last: { complete: string } = { complete: at(6) };
  const placesAt = (time: string): Pick<Parameters<typeof createChanges>[0], 'files' | 'logger' | 'clock' | 'home' | 'workspace'> => ({
    files,
    logger: createLoggerFake(),
    clock: createClockFake(time, 0),
    home: HOME,
    workspace: WORKSPACE,
  });
  return {
    files,
    update: async (time, rows = [], isSmall = false) => {
      if (!isSmall) last.complete = time;
      await files.writeText(`${STORE}/.last-update.json`, JSON.stringify({ at: last.complete, last_run: time }));
      if (rows.length > 0) await files.writeText(`${STORE}/_runs/${time.replaceAll(':', '-')}/problems.jsonl`, `${rows.join('\n')}\n`);
    },
    changes: async (time, restAsOf) => {
      const collect = { ok: true, startedAt: time, endedAt: time, sources: SOURCES, agentPlugins: [], ...(restAsOf !== undefined && { restAsOf }) };
      await files.writeText(COLLECT, JSON.stringify(collect));
      const kept = await files.readText(STATE);
      const { snapshot } = JSON.parse(kept.ok ? kept.value : '{}') as { readonly snapshot?: string };
      const store = createStoreFake({ indexes: { [INDEX]: [], [`${HOME}/${snapshot ?? SNAPSHOT}`]: [] } });
      const made = await createChanges({ ...placesAt(time), store, storeFolder: STORE, plugins: [], accounted: [], marker: `${HOME}/store-sync.json` })(COLLECT);
      if (!made.ok) throw new Error(made.error.message);
      return { summary: made.value, digest: files.written[made.value.digestFile] ?? '' };
    },
    plan: async (time) => {
      const made = await createPlan({ ...placesAt(time), reader: createStoreFake({ indexes: {} }), store: STORE, version: '0.1.0', computerZone: 'UTC' })(COLLECT, TEXT);
      if (!made.ok) throw new Error(made.error.message);
      return (files.written[made.value.file] ?? '').split('\n').filter((line) => line.startsWith('- **Not '));
    },
    sources: () =>
      Object.entries(files.written)
        .findLast(([path]) => path.startsWith(`${WORKSPACE}/ask-marcel-plan-`))?.[1]
        .split('\n')
        .find((line) => line.startsWith('- Sources:')),
    done: async (time) => {
      const { files: disk, logger } = placesAt(time);
      expect(await createDone({ files: disk, logger, home: HOME, workspace: WORKSPACE, storeFolder: STORE, plugins: [], agentPlugins: [] })(COLLECT)).toMatchObject({ ok: true });
    },
  };
};

// What one whole run tells: the lines of its plan. The digest must have the same ones, and a run with nothing else new goes on only for them.
const toldBy = async ({ changes, plan, done }: World, time: string, restAsOf?: string): Promise<ReadonlyArray<string>> => {
  const { summary, digest } = await changes(time, restAsOf);
  const lines = await plan(time);
  await done(time);
  expect(digest.split('\n').filter((line) => line.startsWith('- **Not '))).toEqual([...lines]);
  expect(digest.includes('mail that is not complete')).toBe(lines.length > 0);
  expect(summary.nothingNew).toBe(lines.length === 0);
  return lines;
};

describe('a conversation that is too large for one update', () => {
  it('is told one time with its name and the reason, and not each day', async () => {
    const world = newWorld();
    await world.update(at(7), [slow('Page changed', 12)]);
    expect(await toldBy(world, at(7))).toEqual([lineOf('Page changed', 12)]);

    await world.update(at(7, 2), [slow('Page changed', 90)]);

    expect(await toldBy(world, at(7, 2))).toEqual([]);
  });

  it('has its own section in the digest, which says how to read it now and asks for the plan', async () => {
    const world = newWorld();
    await world.update(at(7), [slow('Page changed', 12)]);

    const { digest } = await world.changes(at(7));

    expect(digest).toContain(
      `\n\n## Tell the owner: mail that is not complete in the copy\n\n${lineOf('Page changed', 12)}\n\nWhen this run needs one of these conversations, read it live with \`ask-marcel-office-read\`.\nDo not stop this run as one with nothing new: make the plan.\n\n`
    );
  });

  it('is told in the next plan, with the count of today, when the run that saw it did not close', async () => {
    const world = newWorld();
    await world.update(at(7), [slow('Page changed', 12)]);
    await world.changes(at(7));

    await world.update(at(8), [slow('Page changed', 40)]);

    expect(await toldBy(world, at(8))).toEqual([lineOf('Page changed', 40)]);
  });

  it('is told again after a scheduled run that the owner did not continue', async () => {
    const world = newWorld();
    await world.update(at(7), [slow('Page changed', 12)]);
    await toldBy(world, at(7));
    await world.files.writeText(`${HOME}/pending-run.json`, JSON.stringify({ run: `${HOME}/runs/2026-12-01T07-00-00Z` }));

    expect(await toldBy(world, at(8))).toEqual([lineOf('Page changed', 12)]);
    expect(await toldBy(world, at(9))).toEqual([]);
  });

  it('is not told when it came whole before a run told it', async () => {
    const world = newWorld();
    await world.update(at(7), [slow('Page changed', 12)]);
    await world.changes(at(7));

    await world.update(at(8));

    expect(await toldBy(world, at(8))).toEqual([]);
  });

  it('that ends and waits again is quiet for 30 days, and then news', async () => {
    const world = newWorld();
    await world.update(at(7), [slow('Page changed', 12)]);
    await toldBy(world, at(7));
    await world.update(at(7, 2));
    expect(await toldBy(world, at(7, 2))).toEqual([]);

    await world.update(at(7, 5), [slow('Page changed', 274)]);
    expect(await toldBy(world, at(7, 5))).toEqual([]);
    await world.update(at(6, 31));
    expect(await toldBy(world, at(6, 31))).toEqual([]);
    await world.update(at(7, 31));
    expect(await toldBy(world, at(7, 31))).toEqual([]);
    await world.update(at(8, 31), [slow('Page changed', 270)]);
    expect(await toldBy(world, at(8, 31))).toEqual([lineOf('Page changed', 270)]);
  });

  it('is named with its group, and two with one name in two places are two', async () => {
    const world = newWorld();
    await world.update(at(7), [slow('Page changed', 12), slow('Page changed', 30, PUMPS)]);

    expect(await toldBy(world, at(7))).toEqual([lineOf('Page changed', 12), lineOf('Page changed', 30).replace('changed"', 'changed" of the group Pumps')]);
  });

  it('has a name of another person: no sign in it changes the plan, and a long one is cut', async () => {
    const world = newWorld();
    await world.update(at(7), [slow(`**Look** [here](https://example.com)\n${'x'.repeat(60)}`, 12)]);

    const [line = '', ...more] = await toldBy(world, at(7));

    expect(more).toEqual([]);
    expect(line).toContain(String.raw`the conversation "\*\*Look\*\* \[here\](https:\//example.com) xxx`);
    expect(line).toContain('..."');
  });
});

describe('a conversation with no known subject', () => {
  it.each([null, ''])('is not told with its id as a name: %p', async (subject) => {
    const world = newWorld();
    await world.update(at(7), [slow('8ae2a41095', 12, { subject })]);

    const [line = ''] = await toldBy(world, at(7));

    expect(line).toStartWith('- **Not complete in your copy: a conversation with no known subject.** It is too large');
  });

  it('and another one are two', async () => {
    const world = newWorld();
    await world.update(at(7), [slow('8ae2a41095', 12, { subject: null })]);
    await toldBy(world, at(7));
    await world.update(at(8), [slow('8ae2a41095', 12, { subject: null }), slow('a461b472cb', 12, { subject: null })]);

    expect(await toldBy(world, at(8))).toHaveLength(1);
  });
});

describe('what the file of the told mail keeps', () => {
  it('leaves the next conversation as news', async () => {
    const world = newWorld();
    await world.update(at(7), [slow('Page changed', 12)]);
    await toldBy(world, at(7));

    await world.update(at(8), [slow('Page changed', 40), slow('Another one', 3)]);

    expect(await toldBy(world, at(8))).toEqual([lineOf('Another one', 3)]);
  });

  it('forgets one that no plan told and that came in, so that it is news when it waits again', async () => {
    const world = newWorld();
    await world.update(at(7), [slow('Page changed', 12)]);
    await world.changes(at(7));
    await world.update(at(8));
    expect(await toldBy(world, at(8))).toEqual([]);

    await world.update(at(9), [slow('Page changed', 200)]);

    expect(await toldBy(world, at(9))).toEqual([lineOf('Page changed', 200)]);
  });

  it('is an empty list after the close of a run with a damaged file', async () => {
    const world = newWorld();
    await world.changes(at(7));
    await world.files.writeText(FILE, '{');
    await world.done(at(7));

    expect(world.files.written[FILE]).toBe('{\n  "mails": []\n}\n');
  });
});

describe('the sources of a plan', () => {
  const [ALL, SOME] = ['- Sources: ask-marcel-office-sync done · commits done', '- Sources: ask-marcel-office-sync done, but some mail waits for the next update · commits done'];

  it('say each day that some mail waits, also when it was told, and no longer when it came', async () => {
    const world = newWorld();
    await world.update(at(7), [slow('Page changed', 12)]);
    await toldBy(world, at(7));
    expect(world.sources()).toBe(SOME);

    await world.update(at(7, 2), [slow('Page changed', 90)]);
    expect(await toldBy(world, at(7, 2))).toEqual([]);
    expect(world.sources()).toBe(SOME);

    await world.update(at(7, 3));
    expect(await toldBy(world, at(7, 3))).toEqual([]);
    expect(world.sources()).toBe(ALL);
  });

  it('are only done with a file of nothing that waits', async () => {
    const world = newWorld();
    await toldBy(world, at(7));

    expect(world.sources()).toBe(ALL);
  });
});

describe('mail that an update did not reach', () => {
  it('is told in each plan as long as it is so, with the count of now', async () => {
    const world = newWorld();
    for (const [day, count] of [40, 40, 1].entries()) {
      await world.update(at(7, day + 1), [left(count, 'conversations')]);
      expect(await toldBy(world, at(7, day + 1))).toEqual([leftLine(count === 1 ? '1 conversation of your mailbox' : '40 conversations of your mailbox')]);
    }
    await world.update(at(7, 4));

    expect(await toldBy(world, at(7, 4))).toEqual([]);
  });

  it('is some folders, or the conversations of a group, and comes before the conversation that is told one time', async () => {
    const world = newWorld();
    const counts = [left(5, 'folders'), left(1, 'folders', PUMPS), left(12, 'threads', PUMPS)];
    const lines = [leftLine('5 folders of your mailbox'), leftLine('1 folder of the group Pumps'), leftLine('12 conversations of the group Pumps')];
    await world.update(at(7), [slow('Page changed', 12), ...counts]);
    expect(await toldBy(world, at(7))).toEqual([...lines, lineOf('Page changed', 12)]);

    await world.update(at(8), [slow('Page changed', 40), ...counts]);
    expect(await toldBy(world, at(8))).toEqual(lines);
  });

  it.each([
    ['folders', [left(35, 'folders')]],
    ['conversations of a group', [slow('Page changed', 12), left(12, 'threads', PUMPS)]],
  ])('makes the digest ask for a live look, and only for reading: %s', async (_, rows) => {
    const world = newWorld();
    await world.update(at(7), rows);

    const { digest } = await world.changes(at(7));

    expect(digest).toContain(
      '\n\nThe update did not read all mail, so look live before the triage, as `references/folder-roles.md`, section 3, says: list all mail folders with their counts, and read the new mail that the copy does not have.\nOnly read. Start with the folders that have new mail, and name in the plan what you did not look at.\n\nWhen this run needs'
    );
  });

  it('is on the first page of a long plan and in its annex, and a conversation is only in the annex', async () => {
    const world = newWorld();
    await world.files.writeText(`${HOME}/items.json`, LONG_LIST);
    await world.update(at(7), [slow('Page changed', 12), left(35, 'folders')]);
    await world.changes(at(7));

    const count = leftLine('35 folders of your mailbox');
    expect(await world.plan(at(7))).toEqual([count, count, lineOf('Page changed', 12)]);
  });

  it('is not on the first page when the last update read all', async () => {
    const world = newWorld();
    await world.files.writeText(`${HOME}/items.json`, LONG_LIST);
    await world.update(at(7), [slow('Page changed', 12)]);
    await world.changes(at(7));

    expect(await world.plan(at(7))).toEqual([lineOf('Page changed', 12)]);
  });
});

const mails = (count: number): string[] => Array.from({ length: count }, (_, index) => slow(`Mail ${index}`, 12));
const linesOf = (names: ReadonlyArray<number>): string[] => names.map((index) => lineOf(`Mail ${index}`, 12));

describe('many conversations that are partly read', () => {
  it('are five lines at most, and the next plans name the others', async () => {
    const world = newWorld();
    await world.update(at(7), mails(7));
    expect(await toldBy(world, at(7))).toEqual([...linesOf([0, 1, 2, 3, 4]), '- **Not complete in your copy:** and 2 more. The next plan names them.']);

    await world.update(at(8), mails(7));
    expect(await toldBy(world, at(8))).toEqual(linesOf([5, 6]));

    await world.update(at(9), mails(7));
    expect(await toldBy(world, at(9))).toEqual([]);
  });

  it('have no count when there are five', async () => {
    const world = newWorld();
    await world.update(at(7), mails(5));

    expect(await toldBy(world, at(7))).toEqual(linesOf([0, 1, 2, 3, 4]));
  });

  it('with one subject are one line with their number, and the others keep their places', async () => {
    const same = Array.from({ length: 6 }, (_, index) => slow('Page changed', index + 1));
    const notices =
      '- **Not complete in your copy: 6 conversations "Page changed".** They are too large for one update. Each update goes on with them, and new mail comes first. Until then, read them in Outlook.';
    const world = newWorld();
    await world.update(at(7), [...same, ...mails(4), slow('Page changed', 9, PUMPS)]);
    expect(await toldBy(world, at(7))).toEqual([notices, ...linesOf([0, 1, 2, 3]), '- **Not complete in your copy:** and 1 more. The next plan names them.']);

    await world.update(at(8), [...same, ...mails(4), slow('Page changed', 9, PUMPS)]);
    expect(await toldBy(world, at(8))).toEqual([lineOf('Page changed', 9).replace('changed"', 'changed" of the group Pumps')]);

    await world.update(at(9), same);
    expect(await toldBy(world, at(9))).toEqual([]);
  });

  it('that came in before a plan named them are not told', async () => {
    const world = newWorld();
    await world.update(at(7), mails(7));
    await toldBy(world, at(7));

    await world.update(at(8), mails(6));

    expect(await toldBy(world, at(8))).toEqual(linesOf([5]));
  });
});

describe('a small update after the complete one', () => {
  it('says what waits in the mailbox now, and nothing of the groups', async () => {
    const world = newWorld();
    await world.update(at(7), [slow('Page changed', 12), slow('Rota', 30, PUMPS)]);
    await world.update(at(8), [slow('Another one', 3)], true);

    expect(await toldBy(world, at(8), at(7))).toEqual([lineOf('Another one', 3), lineOf('Rota', 30).replace('Rota"', 'Rota" of the group Pumps')]);
  });

  it('that read the rest leaves nothing to tell', async () => {
    const world = newWorld();
    await world.update(at(7), [slow('Page changed', 12)]);
    await world.update(at(8), [], true);

    expect(await toldBy(world, at(8), at(7))).toEqual([]);
  });

  it('whose problems are not known changes nothing', async () => {
    const world = newWorld();
    await world.update(at(7), [slow('Page changed', 12)]);

    expect(await toldBy(world, at(8), at(7))).toEqual([lineOf('Page changed', 12)]);
  });
});

describe('a copy with nothing that waits', () => {
  it('gets no file', async () => {
    const world = newWorld();
    expect(await toldBy(world, at(7))).toEqual([]);
    await world.update(at(8));
    expect(await toldBy(world, at(8))).toEqual([]);

    expect(Object.keys(world.files.written)).not.toContain(FILE);
  });

  it.each([
    ['another version', slow('A', 1, { version: 2 })],
    ['another source', slow('A', 1, { source_kind: 'chats' })],
    ['a file that waits', slow('A', 1, { waits: 'file' })],
    ['no sign', slow('A', 1, { waits: undefined })],
    ['another sign', slow('A', 1, { waits: true })],
  ])('is not changed by a row with %s', async (_, problem) => {
    const world = newWorld();
    await world.update(at(7), [problem]);

    expect(await toldBy(world, at(7))).toEqual([]);
  });

  it.each(['{', '{"mails":3}', '{"mails":[3,{"key":"a"},{"line":"b"}]}'])('starts again with a damaged file: %s', async (text) => {
    const world = newWorld();
    await world.files.writeText(FILE, text);
    await world.update(at(7), [slow('Page changed', 12)]);

    expect(await toldBy(world, at(7))).toEqual([lineOf('Page changed', 12)]);
  });
});
