import { describe, expect, it } from 'bun:test';
import { failedLines, failedRowsIn } from './failed-source.ts';
import { isWrongName, plainReason } from './plain-reason.ts';

// Names of sources with a word that also names a cause.
const NAMES = ['Leads', 'Busy bees', 'Forbidden garden', "Sam's sign in again", 'Timeout (HTTP 404) club', 'ENOSPC'];
const COPIES = ['/home/sam/Access denied/copy', String.raw`C:\Users\Too many\copy`];

const LOST_RECORD = 'the record of its copy is damaged, so nothing new comes in. Ask for it again. If it has a new name in Microsoft 365, use that name.';
const READ_AGAIN = 'the record of its copy was damaged. Ask Marcel reads all of it again by itself.';
const NOT_ITS_FOLDER = 'your copy has a folder with this name, and it is not known to be its own. Move that folder out of the copy, then ask for it again.';
const NOT_READ = 'Ask Marcel could not read the copy on your disk. Close the programs that use it. Ask Marcel tries again by itself.';
const NO_WRITE = 'Ask Marcel could not write to your disk. If this line stays for some days, ask for help.';
const DISK_FULL = 'your disk is full. Make some space.';
const NO_PART = 'no part of it is chosen for the copy. Ask for it again and say which parts.';
const LOST_LIST =
  'the list of your chosen sources is damaged, so nothing was copied. Put an earlier version of the file .chosen-sources.json back. If you have none, delete the file and choose your sources again.';
const NEWER_LIST = 'a newer version of Ask Marcel wrote the list of your chosen sources, so nothing was copied. Update Ask Marcel, then run it again.';
const CUT_COPY = 'its first copy stopped before it was complete. Ask for it again.';
const CUT_LIST = 'Teams did not give the whole list of your chats, and this one is not in it. Look at the name. Ask Marcel tries again by itself.';
const PART_OF_NAME = 'Ask Marcel needs the whole name of this chat. Give it, then ask for it again.';
const NOT_KNOWN = 'Ask Marcel does not know why. If this line stays for some days, ask for help.';

type Text = (name: string, copy: string) => string;
const stateOf: Text = (name, copy) => `${copy}/Teams/${name}/.sync-state.json`;
const lostRecord: Text = (name, copy) =>
  `${stateOf(name, copy)} is damaged and does not say any more what it is the record of. The damaged one is kept in ${copy}/_archive/2026-01-03/Teams/${name}/.sync-state.json. ` +
  `The files of ${name} stay, and no run brings anything new to them. Run ask-marcel-office-sync and choose ${name} again. ` +
  `If ${name} has another name in Microsoft 365 now, choose it under that name, and move the folder ${copy}/Teams/${name} out of your copy.`;
const wayOut: Text = (name, copy) => `Nothing was written there. To go on, move the folder ${copy}/Teams/${name} out of your copy, then choose ${name} again.`;

// The messages of ask-marcel-office-sync 0.4.0 that hold the name of a source, or a path with its folder.
const MESSAGES: ReadonlyArray<readonly [string, Text, string]> = [
  ['a record that names no source', lostRecord, LOST_RECORD],
  ['a damaged record', (name, copy) => `${stateOf(name, copy)} is damaged. A run that is no dry run keeps a copy of it and reads everything of this source again.`, READ_AGAIN],
  [
    'a folder that nobody owns',
    (name, copy) => `${stateOf(name, copy)} is damaged, and nothing says any more whose files are in this folder. ${wayOut(name, copy)}`,
    NOT_ITS_FOLDER,
  ],
  ['a folder of another source', (name, copy) => `${copy}/Teams/${name} holds the files of another source with the name ${name}. ${wayOut(name, copy)}`, NOT_ITS_FOLDER],
  [
    'a record that the disk refuses',
    (name, copy) =>
      `${stateOf(name, copy)} cannot be read (EBUSY: resource busy or locked, open '${stateOf(name, copy)}'). Another program can have it open, or you have no right to read it.`,
    NOT_READ,
  ],
  [
    'a folder that the disk refuses',
    (name, copy) => `${copy}/Teams/${name} cannot be read (EIO: i/o error). You can have no right to read it, or its disk is not there.`,
    NOT_READ,
  ],
  ['a list that the disk refuses', (_, copy) => `${copy}/.reread-sources.json cannot be read (EIO: i/o error). Close each program that uses this file, then run again.`, NOT_READ],
  [
    'a list of the chosen sources that the disk refuses',
    (_, copy) =>
      `${copy}/.chosen-sources.json cannot be read (EIO: i/o error). Nothing was copied, and your copy stays as it is. Close each program that uses this file, then run again.`,
    NOT_READ,
  ],
  [
    'a damaged list of the chosen sources',
    (_, copy) =>
      `${copy}/.chosen-sources.json is damaged (not JSON). Nothing was copied, and your copy stays as it is. Put an earlier version of this file back, then choose again what you chose since.`,
    LOST_LIST,
  ],
  [
    'a list of the chosen sources that a newer version wrote',
    (_, copy) =>
      `${copy}/.chosen-sources.json cannot be read. A newer version of ask-marcel-office-sync wrote it. Nothing was copied, and the file is good: update ask-marcel-office-sync, then run again.`,
    NEWER_LIST,
  ],
  ['a source that this version does not know', (name) => `nothing is asked for by ${name}`, NOT_KNOWN],
  [
    'settings with no first day',
    (_, copy) => `${copy}/.sync-settings.json does not say a day like 2026-01-31, a number of days like 7, or all; run with --since or --since-days to set it again`,
    NOT_KNOWN,
  ],
  ['a lock that cannot be made', (_, copy) => `ask-marcel-office-sync cannot make ${copy}/.sync.lock: EIO: i/o error, open '${copy}/.sync.lock'`, NOT_KNOWN],
  [
    'a lock that another run takes',
    (_, copy) => `ask-marcel-office-sync cannot make ${copy}/.sync.lock: another process takes it now. When this message stays, delete ${copy}/.sync.lock.left`,
    NOT_KNOWN,
  ],
  ['settings that keep the old name', (_, copy) => `cannot rename ${copy}/.decant.json to ${copy}/.sync-settings.json: EIO: i/o error, rename '${copy}/.decant.json'`, NOT_KNOWN],
  ['a file in the way', (name, copy) => `a file is already at ${copy}/Teams/${name}/a.md`, NOT_KNOWN],
  ['a file outside the copy', (name, copy) => `outside the knowledge base ${copy}: ${copy}/../${name}/a.md`, NOT_KNOWN],
  [
    'a damaged record with no copy',
    (name, copy) => `${stateOf(name, copy)} is damaged, and no copy of it could be made: EACCES: permission denied, open '${stateOf(name, copy)}'`,
    NO_WRITE,
  ],
  ['a full disk', (name, copy) => `${stateOf(name, copy)} will not write: ENOSPC: no space left on device, write '${stateOf(name, copy)}'`, DISK_FULL],
  ['a state of a plan', (name, copy) => `the state in ${copy}/Planner/${name} will not read: EIO: i/o error, read '${copy}/Planner/${name}'`, NOT_KNOWN],
  [
    'the zone of the chats',
    (_, copy) => `the time zone stays UTC, since ${copy}/Chats/.sync-state.json cannot be read or written: EIO: i/o error. Run the same command again`,
    NOT_KNOWN,
  ],
  ['a record that the disk does not write', (name, copy) => `${stateOf(name, copy)} will not write: EIO: i/o error, write`, NOT_KNOWN],
  ['a damaged record that the disk does not copy', (name, copy) => `${stateOf(name, copy)} is damaged, and no copy of it could be made: EIO: i/o error, copyfile`, NOT_KNOWN],
  ['a fault of the disk', (name, copy) => `EIO: i/o error, rename '${stateOf(name, copy)}.new' -> '${stateOf(name, copy)}'`, NOT_KNOWN],
  ['a file that is gone', (name, copy) => `no such file: ${stateOf(name, copy)}`, NOT_KNOWN],
  ['no libraries', (name) => `You have not chosen the libraries of ${name} yet. Run ask-marcel-office-sync, choose ${name}, then its libraries.`, NO_PART],
  ['no channels', (name) => `You have not chosen the channels of ${name} yet. Run ask-marcel-office-sync, choose ${name}, then its channels.`, NO_PART],
  [
    'a cut first copy',
    (name) => `Nothing of ${name} is in your copy: the first copy was interrupted. Run ask-marcel-office-sync, choose ${name} again, and it brings the rest.`,
    CUT_COPY,
  ],
  [
    'a chat outside a cut list',
    (name) => `no chat in the list that Teams gave is named ${name}. Teams said that there are more chats, and gave no way to ask for them (HTTP 413)`,
    CUT_LIST,
  ],
  ['a part of a chat name', (name) => `${name} is a part of one name, give the whole name or the id: ${name} and Lee. Teams said that there are more chats`, PART_OF_NAME],
];

// The row of the problem file for a source whose record is lost.
const rowOf = (name: string): string =>
  JSON.stringify({
    version: 1,
    source_kind: 'team',
    source: name,
    list: 'failed',
    item: name,
    message: `failed at readState: ${lostRecord(name, '/copy')}`,
  });

describe('a word in the name of a source, or in the path of the copy, never gives the reason', () => {
  it.each(MESSAGES)('%s', (_, text, plain) => {
    const reasons = NAMES.flatMap((name) => COPIES.map((copy) => plainReason(text(name, copy))));

    expect(new Set(reasons)).toEqual(new Set([plain]));
  });

  it('the plan says for a damaged record what the owner does', () => {
    const since = '2026-12-01T08:00:00.000Z';
    const sources = failedRowsIn(['Leads', 'Busy bees'].map((name) => rowOf(name)).join('\n')).map((one) => ({ ...one, since, exact: true, readTo: since }));

    expect(failedLines({ sources }, 'UTC')).toEqual([
      `- **Not updated: Leads**, since 2026-12-01 08:00. Reason: ${LOST_RECORD}`,
      `- **Not updated: Busy bees**, since 2026-12-01 08:00. Reason: ${LOST_RECORD}`,
    ]);
  });

  it('a refusal of Microsoft with words like the ones of the sync tool keeps its own reason', () => {
    const texts = ['HTTP 403: The item cannot be read (accessDenied)', 'HTTP 403: The item cannot be read (accessDenied). Try again later.'];

    expect(texts.map((text) => plainReason(text))).toEqual(texts.map(() => 'Microsoft refused the access. Ask its owner to give you access.'));
  });

  it('only a longer name helps for a part of a chat name, and a chat outside a cut list can come later', () => {
    expect([isWrongName(PART_OF_NAME), isWrongName(CUT_LIST)]).toEqual([true, false]);
  });
});
