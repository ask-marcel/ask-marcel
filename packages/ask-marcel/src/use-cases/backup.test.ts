import { describe, expect, it } from 'bun:test';
import { readBackup } from '../domain/backup-file.ts';
import type { BackupWorld } from '../test-helpers/backup-world.ts';
import { backupWorld, bookOf, HOME, PLAN, PLUGIN, WORK, WORKSPACE } from '../test-helpers/backup-world.ts';
import { createLoggerFake } from '../test-helpers/logger-fake.ts';
import type { PlainDisk } from '../test-helpers/plain-disk.ts';
import type { BackupOptions } from './backup.ts';
import { createBackup } from './backup.ts';

const FOLDER = `${WORK}/backups`;
const FILE = `${FOLDER}/ask-marcel-backup-2026-12-08-1615.zip`;
const SECRET = 'Sunflower7!';
const make = async ({ deps }: BackupWorld, options: Partial<BackupOptions> = {}): Promise<unknown> => {
  const made = await createBackup(deps)({ cloudOk: false, ...options });
  return made.ok ? made.value : made.error;
};
const inZip = ({ bytes }: PlainDisk): Readonly<Record<string, string>> => {
  const read = readBackup(bytes.get(FILE) ?? new Uint8Array());
  return read.ok ? Object.fromEntries(read.value.files.map(({ path, data }) => [path, new TextDecoder().decode(data)])) : { error: read.error };
};
const backupsOn = ({ bytes }: PlainDisk): ReadonlyArray<string> =>
  bytes
    .keys()
    .filter((path) => path.includes('backup-'))
    .toArray();
const isSame = ({ disk }: BackupWorld): boolean => Object.entries(WORKSPACE).every(([path, text]) => disk.text(path) === text);

describe('a backup of a work folder', () => {
  it('has the fixed list and nothing else, with the same bytes, and its name has the time of the owner', async () => {
    const world = backupWorld();

    expect(await make(world)).toEqual({
      made: true,
      file: FILE,
      bytes: world.disk.bytes.get(FILE)?.length,
      items: { all: 3, open: 2 },
      memoryFiles: 2,
      plugins: 1,
      pluginsOff: 1,
      plan: PLAN,
      leftOut: [],
      programs: [{ plugin: 'orders', files: ['tools/orders.py'] }],
    });
    expect(inZip(world.disk)).toEqual({
      [PLAN]: '## Your notes\n\ncall Lee before noon\n',
      'items.json': WORKSPACE[`${HOME}/items.json`] ?? '',
      'memory/archive/2026-11/decisions.md': '| 2026-11-02 | Offer | yes |\n',
      'memory/profile.md': 'Time zone: Asia/Tokyo\r\n',
      'plugins-off/boards.md': PLUGIN,
      'plugins/orders.md': PLUGIN,
    });
    expect(isSame(world)).toBe(true);
    expect(backupsOn(world.disk)).toEqual([FILE]);
  });

  it('writes only counts in the log', async () => {
    const logger = createLoggerFake();
    await make(backupWorld({}, { logger }));

    expect(logger.calls).toEqual([{ level: 'info', event: 'backup.made', meta: { bytes: expect.any(Number), files: 6, leftOut: 0 } }]);
  });

  it('names each other thing in the folders of the list, and leaves it out', async () => {
    const world = backupWorld({
      texts: {
        [`${HOME}/memory/photo.png`]: 'x',
        [`${HOME}/memory/deep/a.md`]: 'x',
        [`${HOME}/memory/archive/old/a.md`]: 'x',
        [`${HOME}/plugins/orders.py`]: 'x',
        [`${HOME}/memory/A.md`]: '1',
        [`${HOME}/memory/a.md`]: '2',
      },
    });

    expect(await make(world)).toMatchObject({
      memoryFiles: 3,
      leftOut: [
        { path: 'memory/a.md', why: 'same-name' },
        { path: 'memory/archive/old', why: 'not-in-list' },
        { path: 'memory/deep', why: 'not-in-list' },
        { path: 'memory/photo.png', why: 'not-in-list' },
        { path: 'plugins/orders.py', why: 'not-in-list' },
      ],
    });
    expect(inZip(world.disk)).toMatchObject({ 'memory/A.md': '1' });
  });

  it('never follows a link: to the sign-in keys, to a folder in another place, or in place of the items', async () => {
    const world = backupWorld({
      texts: { '/home/kim/other/a.md': 'other', [`${HOME}/items.json`]: '' },
      links: {
        [`${HOME}/memory/keys.md`]: '/home/kim/.ask-marcel/token-cache.json',
        [`${HOME}/memory/archive/2026-10`]: '/home/kim/other',
        [`${HOME}/items.json`]: '/home/kim/.ask-marcel/token-cache.json',
        [`${HOME}/plugins`]: '/home/kim/other',
      },
    });
    world.disk.bytes.delete(`${HOME}/plugins/orders.md`);

    expect(await make(world)).toMatchObject({
      items: null,
      plugins: 0,
      leftOut: [
        { path: 'items.json', why: 'link' },
        { path: 'memory/archive/2026-10', why: 'link' },
        { path: 'memory/keys.md', why: 'link' },
        { path: 'plugins', why: 'link' },
      ],
    });
    expect(Object.keys(inZip(world.disk))).toEqual([PLAN, 'memory/archive/2026-11/decisions.md', 'memory/profile.md', 'plugins-off/boards.md']);
  });

  it.each(['memory/wifi.md', 'memory/archive/2026-11/wifi.md', 'plugins/wifi.md', 'plugins-off/wifi.md'])(
    'leaves out %s with a key in it, and names it with its line, never the key',
    async (path) => {
      const world = backupWorld({ texts: { [`${HOME}/${path}`]: `# Wifi\n\nPassword: ${SECRET}\n` } });
      const made = await make(world);

      expect(made).toMatchObject({ made: true, leftOut: [{ path, why: 'key', line: 3 }] });
      expect(JSON.stringify(made)).not.toContain(SECRET);
      expect(Object.keys(inZip(world.disk))).not.toContain(path);
    }
  );

  it('leaves out a week plan with a key, and keeps the items with one but gives their numbers', async () => {
    const texts = { [`${WORK}/${PLAN}`]: `## Your notes\nPassword: ${SECRET}\n`, [`${HOME}/items.json`]: bookOf([1, 'open', 'a'], [2, 'open', `The password: ${SECRET}`]) };
    const made = await make(backupWorld({ texts }));

    expect(made).toMatchObject({ plan: null, items: { all: 2, open: 2 }, itemsWithKey: [2], leftOut: [{ path: PLAN, why: 'key', line: 2 }] });
    expect(JSON.stringify(made)).not.toContain(SECRET);
  });

  it('keeps an item file that cannot be read as it is, and says so; a file that is no text stays out', async () => {
    const world = backupWorld({ texts: { [`${HOME}/items.json`]: '{"nextId":', [`${HOME}/memory/b.md`]: new Uint8Array([0xff, 0xfe]) } });

    expect(await make(world)).toMatchObject({ items: null, itemsUnread: 'nextId must be a whole number', leftOut: [{ path: 'memory/b.md', why: 'no-text' }] });
    expect(inZip(world.disk)).toMatchObject({ 'items.json': '{"nextId":' });
  });

  it('names only the programs that are there, and none for a plugin with no program', async () => {
    const texts = {
      [`${HOME}/plugins/rule.md`]: '---\nkind: rule\nsteps: plan\n---\n## Rules\n- Short.\n',
      [`${HOME}/plugins/gone.md`]: PLUGIN.replace('orders.py', 'gone.py'),
      [`${HOME}/plugins/bad.md`]: 'x',
    };

    expect(await make(backupWorld({ texts }))).toMatchObject({ plugins: 4, programs: [{ plugin: 'orders', files: ['tools/orders.py'] }] });
  });
});

describe('the file of a backup', () => {
  it('is never written over: two in one minute, one after the other or at the same time, are two files', async () => {
    const world = backupWorld();
    await make(world);
    const first = world.disk.bytes.get(FILE);
    await Promise.all([make(world), make(world)]);

    expect(backupsOn(world.disk).toSorted((one, other) => one.length - other.length || one.localeCompare(other))).toEqual([
      FILE,
      FILE.replace('.zip', '-2.zip'),
      FILE.replace('.zip', '-3.zip'),
    ]);
    expect(world.disk.bytes.get(FILE)).toBe(first);
  });

  it('leaves the unfinished file of another start alone, and stops when each name is taken', async () => {
    const world = backupWorld({ texts: { [`${FILE}.part`]: 'half' } });

    expect(await make(world)).toMatchObject({ file: FILE.replace('.zip', '-2.zip') });
    expect(world.disk.text(`${FILE}.part`)).toBe('half');
    expect(await make(backupWorld({ fault: ({ act }) => (act === 'create' ? 'taken' : undefined) }))).toMatchObject({
      step: 'backup',
      cause: 'taken',
      message: `each name for this minute is taken in ${FOLDER}. No backup was made`,
    });
  });

  it('is not there after a full disk, and the answer says why', async () => {
    const world = backupWorld({ fault: ({ act }) => (act === 'create' ? 'disk-full' : undefined) });

    expect(await make(world)).toEqual({ step: 'backup', cause: 'disk-full', message: `cannot write ${FILE}: the disk is full. No backup was made` });
    expect(backupsOn(world.disk)).toEqual([]);
  });

  it('is read again before it gets its name: other bytes on the disk are no backup', async () => {
    const world = backupWorld({
      fault: ({ act, path }, disk) => {
        const part = act === 'read' && path.endsWith('.part') ? disk.get(path) : undefined;
        if (part !== undefined) disk.set(path, part.with(200, (part[200] ?? 0) ^ 1));
      },
    });

    expect(await make(world)).toMatchObject({ cause: 'not-the-same', message: expect.stringContaining('No backup was made') });
    expect(backupsOn(world.disk)).toEqual([]);
  });

  it('is a right zip of other files: that is no backup either', async () => {
    const other = backupWorld({ texts: { [`${HOME}/memory/profile.md`]: 'Time zone: Asia/Seoul\r\n' } });
    await make(other);
    const zip = other.disk.bytes.get(FILE) ?? new Uint8Array();
    const world = backupWorld({
      fault: ({ act, path }, disk) => {
        if (act === 'read' && path.endsWith('.part')) disk.set(path, zip);
      },
    });

    expect(await make(world)).toMatchObject({ cause: 'not-the-same' });
  });

  it.each([
    ['cannot be read again', 'read', 'read-failed', 'not-the-same'],
    ['cannot get its name', 'rename', 'in-use', 'in-use'],
  ] as const)('that %s goes away', async (_name, act, kind, cause) => {
    const world = backupWorld({ fault: (call) => (call.act === act && call.path.endsWith('.part') ? kind : undefined) });

    expect(await make(world)).toMatchObject({ step: 'backup', cause, message: expect.stringMatching(/^(?:the zip was read again and is not right|cannot write .*): .*[^!]$/) });
    expect(backupsOn(world.disk)).toEqual([]);
  });

  it('that cannot be removed after a fault is named', async () => {
    const world = backupWorld({ fault: ({ act, path }) => (path.endsWith('.part') && (act === 'rename' || act === 'remove') ? 'remove-failed' : undefined) });

    expect(await make(world)).toMatchObject({ message: expect.stringContaining(`The unfinished file ${FILE}.part is still there: delete it`) });
  });

  it('takes the next name when another program makes this one in between', async () => {
    const world = backupWorld({
      fault: ({ act, path }, disk) => {
        if (act === 'rename' && path === `${FILE}.part`) disk.set(FILE, new Uint8Array([1]));
      },
    });

    expect(await make(world)).toMatchObject({ file: FILE.replace('.zip', '-2.zip') });
    expect(world.disk.bytes.get(FILE)).toEqual(new Uint8Array([1]));
    expect(world.disk.text(`${FILE}.part`)).toBeUndefined();
  });

  it('is counted from ten on', async () => {
    const texts = Object.fromEntries(Array.from({ length: 8 }, (_, at) => [`${FOLDER}/ask-marcel-backup-2026-12-0${at + 1}-0700.zip`, 'x']));
    const world = backupWorld({ texts: { ...texts, [`${FOLDER}/other.zip`]: 'x' } });

    expect(await make(world)).not.toHaveProperty('backupsThere');
    expect(await make(world)).toMatchObject({ backupsThere: 10 });
  });
});

describe('a backup stops', () => {
  it.each([
    ['read', `${HOME}/memory/profile.md`],
    ['list', `${HOME}/memory`],
    ['list', `${HOME}/memory/archive/2026-11`],
    ['list', HOME],
    ['list', WORK],
  ] as const)('when it cannot %s %s, and names it', async (act, path) => {
    const world = backupWorld({ fault: (call) => (call.act === act && call.path === path ? 'read-failed' : undefined) });

    expect(await make(world)).toEqual({ step: 'backup', cause: 'read-failed', message: `read-failed ${path}. No backup was made` });
    expect(backupsOn(world.disk)).toEqual([]);
  });

  it('over 50 MB, before it reads a file, and names the largest ones', async () => {
    const world = backupWorld({
      texts: {
        [`${HOME}/memory/large.md`]: new Uint8Array(50 * 1024 * 1024),
        [`${HOME}/memory/b.md`]: new Uint8Array(1_500_000),
        [`${HOME}/memory/skipped.png`]: new Uint8Array(3_000_000),
      },
      fault: ({ act, path }) => (act === 'read' && path.includes('large') ? 'read-failed' : undefined),
    });

    expect(await make(world)).toMatchObject({
      cause: 'too-large',
      message: expect.stringMatching(
        /^the files have 51\.4 MB, and a backup takes 50\.0 MB at most\. The largest: memory\/large\.md \(50\.0 MB\), memory\/b\.md \(1\.4 MB\), items\.json \(0\.0 MB\)\. No/
      ),
    });
  });

  it('in a folder with nothing of Ask Marcel', async () => {
    expect(await make(backupWorld({ texts: { '/home/lee/a.txt': 'x' } }, { workspace: '/home/lee', home: '/home/lee/.marcel' }))).toMatchObject({
      cause: 'nothing',
      message: 'there is nothing to back up in /home/lee. No backup was made',
    });
  });
});

describe('the folder for the zip', () => {
  it('can be another one, which must be there', async () => {
    const world = backupWorld({ texts: { '/media/stick/a.txt': 'x' } });

    expect(await make(world, { to: '/media/stick' })).toMatchObject({ file: '/media/stick/ask-marcel-backup-2026-12-08-1615.zip' });
    expect(await make(world, { to: '/media/gone' })).toMatchObject({ cause: 'not-found', message: 'there is no folder /media/gone: not-found /media/gone. No backup was made' });
  });

  it('in a cloud gets nothing before the yes of the owner, and the answer names the cloud', async () => {
    const world = backupWorld({ texts: { '/home/kim/OneDrive - Contoso/a.txt': 'x' } });
    const to = '/home/kim/OneDrive - Contoso';

    expect(await make(world, { to })).toEqual({ made: false, ask: 'cloud', cloud: 'OneDrive', folder: to });
    expect(backupsOn(world.disk)).toEqual([]);
    expect(await make(world, { to, cloudOk: true })).toMatchObject({ made: true, cloud: 'OneDrive' });
    expect(await make(world, { to })).toMatchObject({ made: false });
  });

  it('is seen as a cloud behind a link, and for the work folder itself', async () => {
    const links = { '/home/kim/safe': '/home/kim/Dropbox/safe' };

    expect(await make(backupWorld({ links }), { to: '/home/kim/safe' })).toMatchObject({ made: false, cloud: 'Dropbox' });
    expect(await make(backupWorld({ links: { [FOLDER]: '/home/kim/Dropbox/safe' } }))).toMatchObject({ made: false, cloud: 'Dropbox', folder: FOLDER });
    expect(await make(backupWorld({ links: { [WORK]: '/home/kim/Nextcloud/marcel' } }))).toMatchObject({ made: false, cloud: 'Nextcloud' });
    expect(await make(backupWorld({}, { oneDrives: [WORK] }))).toMatchObject({ made: false, cloud: 'OneDrive' });
  });
});
