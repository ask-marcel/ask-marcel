import { describe, expect, it } from 'bun:test';
import { createClockFake } from '../test-helpers/clock-fake.ts';
import { createFilesFake } from '../test-helpers/files-fake.ts';
import type { FilesFakeSeed } from '../test-helpers/files-fake.ts';
import { createLoggerFake } from '../test-helpers/logger-fake.ts';
import { createStoreFake } from '../test-helpers/store-fake.ts';
import type { StoreFakeSeed } from '../test-helpers/store-fake.ts';
import { createChanges } from './changes.ts';

// The first run of the ask-marcel-office-sync that keeps the quoted part writes each group thread note again one time, with no row in
// its change file (ask-marcel-office-sync `docs/change-file.md`, "The rows of a group inbox").
const HOME = 'work/.marcel';
const STORE = `${HOME}/store`;
const RUNS = `${STORE}/_runs`;
const COLLECT = 'work/collect-output.json';
const CURSOR = '2026-11-16T08:00:00.000Z';
const SNAPSHOT = 'state/messages-2026-11-16T08-00-00Z.jsonl';
const AFTER = '2026-11-17T07:56:00.000Z';
const NOTE = 'Group inboxes/Planning/threads/2026-11-10-venue/venue.md';
const CHANGE_FILE = '2026-11-17T07-55-01.000Z/changes.jsonl';

const noteOf = (lastMessage: string): string => ['---', 'subject: Venue', `last_message: "${lastMessage}"`, '---', '', '# Venue', ''].join('\n');
const rowOf = (path: string | null): string => JSON.stringify({ source_kind: 'group', kind: 'updated', what: ['new_message'], path });

type Found = { readonly news: unknown; readonly extensionBaseline: unknown; readonly nothingNew: unknown; readonly paths: ReadonlyArray<unknown> };

const run = async (files: FilesFakeSeed, store: StoreFakeSeed): Promise<Found> => {
  const disk = createFilesFake({
    ...files,
    texts: {
      [COLLECT]: JSON.stringify({ ok: true, startedAt: '2026-11-17T07:55:00.000Z', sources: [], agentPlugins: [] }),
      [`${HOME}/state.json`]: JSON.stringify({ cursor: CURSOR, snapshot: SNAPSHOT }),
      ...files.texts,
    },
  });
  const changes = createChanges({
    files: disk,
    store: createStoreFake({ indexes: { [`${HOME}/${SNAPSHOT}`]: [], [`${STORE}/Mailbox/_meta/messages.jsonl`]: [] }, files: [{ path: NOTE, modifiedAt: AFTER }], ...store }),
    clock: createClockFake('2026-11-17T08:00:00.000Z', 0),
    logger: createLoggerFake(),
    home: HOME,
    storeFolder: STORE,
    workspace: 'work',
    plugins: [],
    accounted: [],
    marker: `${HOME}/store-sync.json`,
  });
  const result = await changes(COLLECT);
  if (!result.ok) throw new Error(result.error.message);
  const rows = (disk.written[result.value.changesFile] ?? '').split('\n').filter((line) => line !== '');
  const { news, extensionBaseline, nothingNew } = result.value;
  return { news, extensionBaseline, nothingNew, paths: rows.map((line) => (JSON.parse(line) as { readonly path?: unknown }).path) };
};

const REWRITTEN: Found = { news: 0, extensionBaseline: 1, nothingNew: true, paths: [] };
const NEWS: Found = { news: 1, extensionBaseline: 0, nothingNew: false, paths: [NOTE] };
const oldNote = { [`${STORE}/${NOTE}`]: noteOf('2026-11-10T09:00:00Z') };
const withRuns = (path: string, modifiedAt: string): StoreFakeSeed => ({ outputs: { [RUNS]: [{ path, modifiedAt }] } });

describe('a group thread note that ask-marcel-office-sync wrote again with no change', () => {
  it('is a baseline and not news when the store has no change file for the run', async () => {
    expect(await run({ texts: oldNote }, { missingFolders: [RUNS] })).toEqual(REWRITTEN);
  });

  it('is a baseline when the change files after the cursor name only other notes', async () => {
    const text = `${rowOf('Group inboxes/Planning/threads/other/other.md')}\n${rowOf(null)}\n{"cut`;

    expect(await run({ texts: { ...oldNote, [`${RUNS}/${CHANGE_FILE}`]: text } }, withRuns(CHANGE_FILE, AFTER))).toEqual(REWRITTEN);
  });

  it('is news when a change file after the cursor names it, for example for a post that is gone', async () => {
    expect(await run({ texts: { ...oldNote, [`${RUNS}/${CHANGE_FILE}`]: `${rowOf(NOTE)}\n` } }, withRuns(CHANGE_FILE, AFTER))).toEqual(NEWS);
  });

  it('is a baseline when only a change file from before the cursor names it', async () => {
    const texts = { ...oldNote, [`${RUNS}/${CHANGE_FILE}`]: `${rowOf(NOTE)}\n` };

    expect(await run({ texts }, withRuns(CHANGE_FILE, CURSOR))).toEqual(REWRITTEN);
  });

  it('does not take a problem file of a run for a change file', async () => {
    const problems = '2026-11-17T07-55-01.000Z/problems.jsonl';

    expect(await run({ texts: { ...oldNote, [`${RUNS}/${problems}`]: `${rowOf(NOTE)}\n` } }, withRuns(problems, AFTER))).toEqual(REWRITTEN);
  });

  it('is news when its last post came at the cursor or after it, also with no row: ask-marcel-office-sync can have deleted the run folder', async () => {
    expect(await run({ texts: { [`${STORE}/${NOTE}`]: noteOf(CURSOR) } }, { missingFolders: [RUNS] })).toEqual(NEWS);
  });

  it('is news when the program cannot tell: a change file, the note or its last post cannot be read', async () => {
    const unread = await run({ texts: oldNote, failReadAt: [`${RUNS}/${CHANGE_FILE}`] }, withRuns(CHANGE_FILE, AFTER));
    const noNote = await run({}, { missingFolders: [RUNS] });
    const noField = await run({ texts: { [`${STORE}/${NOTE}`]: '---\nsubject: Venue\n---\n\nlast_message: "2026-11-10T09:00:00Z"\n' } }, { missingFolders: [RUNS] });

    expect([unread, noNote, noField]).toEqual([NEWS, NEWS, NEWS]);
  });

  it.each(['subject: last_message: "2026-11-10T09:00:00Z"', 'last_message: "2026-11-10T09:00:00Z" or later'])(
    'is news when the front matter gives the time of the last post in no line of its own: %s',
    async (line) => {
      const texts = { [`${STORE}/${NOTE}`]: `---\n${line}\n---\n` };

      expect(await run({ texts }, { missingFolders: [RUNS] })).toEqual(NEWS);
    }
  );

  it('changes nothing for a note of another source', async () => {
    const post = 'Teams/Operations/General/kick-off.md';
    const found = await run({ texts: { [`${STORE}/${post}`]: noteOf('2026-11-10T09:00:00Z') } }, { files: [{ path: post, modifiedAt: AFTER }], missingFolders: [RUNS] });

    expect(found).toEqual({ ...NEWS, paths: [post] });
  });
});
