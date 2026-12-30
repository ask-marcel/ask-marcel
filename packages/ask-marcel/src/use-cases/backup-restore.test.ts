import { describe, expect, it } from 'bun:test';
import { readBackup } from '../domain/backup-file.ts';
import { approvalsText, parseApprovals } from '../domain/plugin-approval.ts';
import { bookOf, HOME, PLAN, PLUGIN, WORK, WORKSPACE } from '../test-helpers/backup-world.ts';
import type { PlainDisk } from '../test-helpers/plain-disk.ts';
import type { RestoreWorld } from '../test-helpers/restore-world.ts';
import { ARCHIVE, dataOn, IN_ZIP, OLD_PLAN, restore, restoreWorld, SAFETY, ZIP, zipOf } from '../test-helpers/restore-world.ts';

const DAY = '2026-12-07T09:00:00.000Z';
const yes = (name: string): { readonly name: string; readonly at: string; readonly files: ReadonlyArray<{ readonly path: string; readonly hash: string }> } => ({
  name,
  at: DAY,
  files: [{ path: `.marcel/plugins/${name}.md`, hash: 'abc' }],
});
const pathsOn = ({ bytes }: PlainDisk): ReadonlyArray<string> => bytes.keys().toArray();
const before = dataOn(restoreWorld().disk);
const open = (at: string): Readonly<Record<string, string>> => ({ [`${HOME}/open-plan.json`]: JSON.stringify({ at, startedAt: null }) });

describe('a restore with no yes yet', () => {
  it('shows what is in the zip, what is here now and what goes, and writes nothing', async () => {
    const world = restoreWorld({ texts: { [`${HOME}/memory/new.md`]: 'x' } });
    const files = pathsOn(world.disk);

    expect(await restore(world, { apply: false })).toEqual({
      applied: false,
      backup: {
        at: '2026-12-01T07:15:00.000Z',
        program: '1.2.0',
        days: 7,
        tooOldForFirstRun: false,
        leftOut: [],
        items: { all: 1, open: 1 },
        memoryFiles: 2,
        plugins: 2,
        pluginsOff: 0,
        plan: OLD_PLAN,
      },
      now: { items: { all: 3, open: 2 }, memoryFiles: 3, plugins: 1, pluginsOff: 1, plan: PLAN },
      runOpen: false,
      memoryOnlyHere: ['memory/archive/2026-11/decisions.md', 'memory/new.md'],
      pluginsToApprove: ['tickets'],
      pluginsReplaced: [],
      rowsOfOwner: ['memory/people.md'],
    });
    expect(pathsOn(world.disk)).toEqual(files);
  });

  it('says that a run is open, that a cloud copies the folder, and that the backup is older than a first run looks back', async () => {
    const old = zipOf(IN_ZIP, { at: new Date('2026-11-24T07:14:59Z') });
    const world = restoreWorld({ texts: open('2026-12-08T06:15:00.000Z') }, { oneDrives: [WORK] }, old);

    expect(await restore(world, { apply: false })).toMatchObject({ runOpen: true, cloud: 'OneDrive', backup: { days: 14, tooOldForFirstRun: true } });
    const newer = zipOf(IN_ZIP, { at: new Date('2026-11-24T07:15:00Z') });
    expect(await restore(restoreWorld({}, {}, newer), { apply: false })).toMatchObject({ backup: { days: 14, tooOldForFirstRun: false } });
    const ahead = zipOf(IN_ZIP, { at: new Date('2027-01-01T07:15:00Z') });
    expect(await restore(restoreWorld({}, {}, ahead), { apply: false })).toMatchObject({ backup: { days: 0 } });
  });
});

describe('a restore', () => {
  it('puts the items, the memory and the plugins back, and keeps each file from before in the archive', async () => {
    const world = restoreWorld({ texts: { [`${HOME}/memory/new.md`]: 'x' } });

    expect(await restore(world)).toMatchObject({
      applied: true,
      before: { file: SAFETY, leftOut: [] },
      archive: ARCHIVE,
      plan: `${WORK}/backups/restored/${OLD_PLAN}`,
      rowsOfOwner: ['memory/people.md'],
      memoryOnlyHere: ['memory/archive/2026-11/decisions.md', 'memory/new.md'],
      pluginsToApprove: ['tickets'],
    });
    const { [OLD_PLAN]: plan, ...files } = IN_ZIP;
    expect(dataOn(world.disk)).toEqual({
      ...files,
      'plugins-off/boards.md': PLUGIN,
      'plugins-approved.json': '{"version":1,"plugins":[]}',
      'store/Mailbox/a.md': 'a mail',
      'context/a.md': 'research',
      'writes.jsonl': '{}',
    });
    expect(world.disk.text(`${WORK}/backups/restored/${OLD_PLAN}`)).toBe(plan);
    expect(world.disk.text(`${WORK}/${PLAN}`)).toBe(WORKSPACE[`${WORK}/${PLAN}`]);
    expect(world.disk.text(`${WORK}/${OLD_PLAN}`)).toBe('the plan of the week before');
    for (const path of ['items.json', 'memory/profile.md', 'memory/archive/2026-11/decisions.md', 'state.json'])
      expect(world.disk.text(`${ARCHIVE}/old/${path}`)).toBe(WORKSPACE[`${HOME}/${path}`]);
    expect(world.disk.text(`${ARCHIVE}/old/memory/new.md`)).toBe('x');
    expect(pathsOn(world.disk).filter((path) => path.startsWith(`${ARCHIVE}/new`))).toEqual([]);
  });

  it('makes a backup of the present data first, and stops when that fails', async () => {
    const world = restoreWorld();
    await restore(world);
    const safety = readBackup(world.disk.bytes.get(SAFETY) ?? new Uint8Array());
    const full = restoreWorld({ fault: ({ act, path }) => (act === 'create' && path.startsWith(SAFETY) ? 'disk-full' : undefined) });

    expect(safety).toMatchObject({ ok: true, value: { files: [{ path: PLAN }, { path: 'items.json' }, {}, {}, {}, {}] } });
    expect(await restore(full)).toMatchObject({
      step: 'backup restore',
      cause: 'disk-full',
      message: `the present data gets a backup first, and that stopped: cannot write ${SAFETY}: the disk is full. No backup was made. Nothing is changed`,
    });
    expect(dataOn(full.disk)).toEqual(before);
  });

  it('works in a new folder with nothing in it', async () => {
    const world = restoreWorld({ texts: { '/home/lee/new/a.txt': 'x' } }, { workspace: '/home/lee/new', home: '/home/lee/new/.marcel' });

    expect(await restore(world)).toMatchObject({ applied: true, before: null, archive: null, pluginsToApprove: ['orders', 'tickets'] });
    expect(world.disk.text('/home/lee/new/.marcel/items.json')).toBe(IN_ZIP['items.json']);
    expect(pathsOn(world.disk).filter((path) => path.includes('/archive/') && path.startsWith('/home/lee'))).toEqual([]);
  });

  it('keeps the memory and the state of its tables when the zip has no memory', async () => {
    const world = restoreWorld({ texts: { [`${HOME}/people-state.json`]: '{}' } }, {}, zipOf({ 'items.json': bookOf() }));

    expect(await restore(world)).toMatchObject({ memoryOnlyHere: [], plan: null, rowsOfOwner: [] });
    expect(dataOn(world.disk)).toMatchObject({ 'memory/profile.md': 'Time zone: Asia/Tokyo\r\n', 'people-state.json': '{}' });
    expect(world.disk.text(`${HOME}/state.json`)).toBeUndefined();
  });

  it('two times in one minute has two archives, and writes over no old week plan', async () => {
    const world = restoreWorld();
    await restore(world);
    await restore(world);
    world.disk.put(`${WORK}/backups/restored/${OLD_PLAN}`, 'the owner wrote in it');

    expect(await restore(world)).toMatchObject({ archive: `${ARCHIVE}-3`, plan: `${WORK}/backups/restored/${OLD_PLAN.replace('.md', '-2.md')}` });
    expect(world.disk.text(`${WORK}/backups/restored/${OLD_PLAN}`)).toBe('the owner wrote in it');
    expect(world.disk.text(`${ARCHIVE}/old/items.json`)).toBe(WORKSPACE[`${HOME}/items.json`]);
    expect(world.disk.text(`${ARCHIVE}-2/old/items.json`)).toBe(IN_ZIP['items.json']);
  });

  it('puts the state of the tables aside with the memory, and the open runs that are old', async () => {
    const names = ['people-state.json', 'glossary-state.json', 'collect-last.json', 'pending-run.json', 'open-plan.json'];
    const texts = { ...Object.fromEntries(names.map((name) => [`${HOME}/${name}`, '{}'])), ...open('2026-12-08T05:15:00.000Z'), [`${HOME}/runs/a/collect.json`]: '{}' };
    const world = restoreWorld({ texts });
    await restore(world);

    for (const name of [...names, 'runs/a/collect.json']) {
      expect(dataOn(world.disk)).not.toHaveProperty([name]);
      expect(world.disk.text(`${ARCHIVE}/old/${name}`)).toBeDefined();
    }
  });
});

describe('a plugin of a restore', () => {
  it('never gets a yes: one that comes back loses the old yes, also for the same text', async () => {
    const approvals = approvalsText(['orders', 'tickets', 'boards'].map((name) => yes(name)));
    const world = restoreWorld({ texts: { [`${HOME}/plugins-approved.json`]: approvals, [`${HOME}/plugins-off/tickets.md`]: IN_ZIP['plugins/tickets.md'] ?? '' } });

    expect(await restore(world)).toMatchObject({ pluginsToApprove: ['tickets'] });
    expect(parseApprovals(world.disk.text(`${HOME}/plugins-approved.json`) ?? '')).toEqual([yes('boards'), yes('orders')]);
    expect(world.disk.text(`${ARCHIVE}/old/plugins-approved.json`)).toBe(approvals);
  });

  it('takes no answer of the owner away that is a no', async () => {
    const answers = approvalsText([yes('tickets')], [yes('boards')]);
    const world = restoreWorld({ texts: { [`${HOME}/plugins-approved.json`]: answers } });
    await restore(world);

    expect(world.disk.text(`${HOME}/plugins-approved.json`)).toBe(approvalsText([], [yes('boards')]));
  });

  it('with another text here moves this one to the archive, and one that is only here stays', async () => {
    const world = restoreWorld({ texts: { [`${HOME}/plugins/orders.md`]: 'my own', [`${HOME}/plugins/mine.md`]: PLUGIN } });

    expect(await restore(world)).toMatchObject({ pluginsToApprove: ['orders', 'tickets'] });
    expect(world.disk.text(`${ARCHIVE}/old/plugins/orders.md`)).toBe('my own');
    expect(dataOn(world.disk)).toMatchObject({ 'plugins/orders.md': PLUGIN, 'plugins/mine.md': PLUGIN });
  });

  it('that is here with another text is named before the yes and after it, on or off, and the same text is not', async () => {
    const texts = { [`${HOME}/plugins/orders.md`]: 'my newer rule', [`${HOME}/plugins-off/boards.md`]: 'my newer text' };
    const zip = zipOf({ ...IN_ZIP, 'plugins/same.md': PLUGIN, 'plugins-off/boards.md': PLUGIN });
    const world = restoreWorld({ texts: { ...texts, [`${HOME}/plugins/same.md`]: PLUGIN } }, {}, zip);
    const said = { pluginsReplaced: ['plugins/orders.md', 'plugins-off/boards.md'], pluginsToApprove: ['orders', 'tickets'] };

    expect(await restore(world, { apply: false })).toMatchObject({ applied: false, ...said });
    expect(await restore(world)).toMatchObject({ applied: true, ...said });
    expect(world.disk.text(`${ARCHIVE}/old/plugins/orders.md`)).toBe('my newer rule');
    expect(world.disk.text(`${ARCHIVE}/old/plugins-off/boards.md`)).toBe('my newer text');
  });

  it('that is a link here, or cannot be read, counts as replaced', async () => {
    const links = { [`${HOME}/plugins/tickets.md`]: '/home/kim/other.md' };

    expect(await restore(restoreWorld({ links }), { apply: false })).toMatchObject({ pluginsReplaced: ['plugins/tickets.md'] });
  });

  it('that was off in the zip waits for no yes', async () => {
    const world = restoreWorld({}, {}, zipOf({ 'plugins-off/tickets.md': PLUGIN }));

    expect(await restore(world)).toMatchObject({ pluginsToApprove: [] });
    expect(dataOn(world.disk)).toMatchObject({ 'plugins-off/tickets.md': PLUGIN });
  });

  it('stops the restore when the list of the yes words cannot be read', async () => {
    const world = restoreWorld({ fault: ({ act, path }) => (act === 'read' && path.endsWith('plugins-approved.json') ? 'read-failed' : undefined) });

    expect(await restore(world)).toMatchObject({ cause: 'read-failed', message: expect.stringContaining('Nothing is changed') });
    expect(dataOn(world.disk)).toEqual(before);
  });
});

describe('a restore is refused, and changes nothing', () => {
  it('for a zip that is not there, is not whole, or has items that cannot be read', async () => {
    const zip = zipOf(IN_ZIP);
    const cut = restoreWorld({}, {}, zip.subarray(0, -1));

    expect(await restore(cut)).toEqual({ step: 'backup restore', cause: 'invalid-backup', message: expect.stringMatching(/^\/media\/stick\/old\.zip: .+\. Nothing is changed$/) });
    expect(dataOn(cut.disk)).toEqual(before);
    expect(cut.disk.text(SAFETY)).toBeUndefined();
    expect(await restore(restoreWorld(), { zip: '/x.zip' })).toMatchObject({ cause: 'not-found', message: 'cannot read /x.zip: not-found /x.zip. Nothing is changed' });
    const message = `${ZIP}: the items in it cannot be read: nextId must be a whole number. Nothing is changed`;
    const bad = zipOf({ 'items.json': '{"nextId":' });
    expect(await restore(restoreWorld({}, {}, bad))).toMatchObject({ cause: 'invalid-backup', message });
  });

  it('while a run is open, or a write works', async () => {
    const planned = restoreWorld({ texts: open('2026-12-08T05:15:01.000Z') });
    const writing = restoreWorld({ texts: { [`${HOME}/writes.lock`]: '{"pid":7,"at":"2026-12-08T07:14:00Z"}' } });
    const left = restoreWorld({ texts: { [`${HOME}/writes.lock`]: '{"pid":8,"at":"2026-12-08T07:14:00Z"}' } });

    for (const { disk, deps } of [planned, writing]) {
      expect(await restore({ disk, deps })).toMatchObject({ cause: 'run-open', message: expect.stringContaining('Nothing is changed') });
      expect(dataOn(disk)).toMatchObject(before);
      expect(disk.text(SAFETY)).toBeUndefined();
    }
    expect(await restore(left)).toMatchObject({ applied: true });
  });

  it('in a cloud folder before the yes: the backup of the present data would go there', async () => {
    const world = restoreWorld({}, { oneDrives: [WORK] });

    expect(await restore(world)).toEqual({ made: false, ask: 'cloud', cloud: 'OneDrive', folder: `${WORK}/backups` });
    expect(dataOn(world.disk)).toEqual(before);
    expect(await restore(world, { cloudOk: true })).toMatchObject({ applied: true, before: { file: SAFETY } });
  });

  it.each(['disk-full', 'write-failed'])('when a new file cannot be written (%s), and no part of it stays', async (kind) => {
    const world = restoreWorld({ fault: ({ act, path }) => (act === 'create' && path.endsWith('new/plugins/tickets.md') ? kind : undefined) });

    expect(await restore(world)).toMatchObject({ cause: kind, message: expect.stringContaining(kind === 'disk-full' ? 'the disk is full' : 'write-failed') });
    expect(dataOn(world.disk)).toEqual(before);
    expect(pathsOn(world.disk).filter((path) => path.startsWith(`${HOME}/archive`))).toEqual([]);
  });

  it('when the old week plan has no place, or the archive has no free name', async () => {
    const placed = (kind: string): RestoreWorld => restoreWorld({ fault: ({ act, path }) => (act === 'create' && path.includes('/restored/') ? kind : undefined) });
    const archive = (answer: string): RestoreWorld => restoreWorld({ fault: ({ act, path }) => (act === 'exists' && path.startsWith(ARCHIVE) ? answer : undefined) });
    const names = Array.from({ length: 100 }, (_, at) => (at === 0 ? ARCHIVE : `${ARCHIVE}-${at + 1}`));
    const taken = restoreWorld({ texts: Object.fromEntries(names.map((name) => [`${name}/a`, 'x'])) });

    expect(await restore(placed('disk-full'))).toMatchObject({ cause: 'disk-full' });
    expect(await restore(placed('taken'))).toMatchObject({ cause: 'taken', message: `there are too many old plans in ${WORK}/backups/restored. Nothing is changed` });
    expect(await restore(archive('unreadable'))).toMatchObject({ cause: 'unreadable', message: `unreadable ${ARCHIVE}. Nothing is changed` });
    expect(await restore(taken)).toMatchObject({ cause: 'taken', message: `each name for a folder is taken in ${HOME}/archive. Nothing is changed` });
    expect(dataOn(taken.disk)).toEqual(before);
  });

  it('when a new file is not the same on the disk', async () => {
    const world = restoreWorld({
      fault: ({ act, path }, disk) => {
        if (act === 'read' && path.endsWith('new/items.json')) disk.set(path, new Uint8Array([1]));
      },
    });

    expect(await restore(world)).toMatchObject({ cause: 'not-the-same', message: `${ARCHIVE}/new/items.json is not right on the disk. Nothing is changed` });
    expect(dataOn(world.disk)).toEqual(before);
  });
});
