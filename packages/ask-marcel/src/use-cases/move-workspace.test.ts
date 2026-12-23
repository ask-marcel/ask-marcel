import { describe, expect, it } from 'bun:test';
import { OLD_HOME_NOTICE } from '../domain/old-names.ts';
import { readMoveNews } from './move-news.ts';
import { createDiskFake } from '../test-helpers/disk-fake.ts';
import { createLoggerFake } from '../test-helpers/logger-fake.ts';
import { APPROVED, BACKUP, LOCK, DONE, NEW, NEWS, OLD, PAGE, PENDING, PLUGIN, RULE, WORK, WORKSPACE, diskWith, moveOn, pathsAfter } from '../test-helpers/move-harness.ts';

describe('the workspace folder with the old name', () => {
  it('gets the new name with each file in it, and the plan files beside it stay', async () => {
    const disk = diskWith();

    expect(await moveOn(disk)()).toEqual(DONE);

    expect(pathsAfter.filter((path) => !disk.texts.has(path))).toHaveLength(0);
    expect(disk.texts.get(`${WORK}/auto-chef-plan-2026-12-21.md`)).toBe('The plan of .auto-chef/x');
    expect(disk.texts.has(LOCK)).toBe(false);
    expect(disk.texts.has(`${NEW}/${PENDING}`)).toBe(false);
  });

  it('leaves a file at the old name, so that an old version can read no folder there and make none', async () => {
    const disk = diskWith();

    await moveOn(disk)();

    const old = disk.texts
      .keys()
      .filter((path) => path.startsWith(OLD))
      .toArray();
    expect(old).toEqual([OLD]);
    expect(disk.texts.get(OLD)).toBe(OLD_HOME_NOTICE);
  });

  it('is named in the files that the program and its agent read a path from, and these name the new folder after the move', async () => {
    const disk = diskWith();

    await moveOn(disk)();

    expect(disk.texts.get(`${NEW}/plugins/tickets.md`)).toBe(PLUGIN.replace('.auto-chef', '.marcel'));
    expect(disk.texts.get(`${NEW}/plugins-off/old.md`)).toBe(PLUGIN.replace('.auto-chef', '.marcel'));
    expect(disk.texts.get(`${NEW}/memory/folder-rules.md`)).toBe('- The deck is in `.marcel/templates/deck.pptx`.');
    expect(disk.texts.get(`${NEW}/context/abc.md`)).toBe('See .marcel/store/Mailbox/a.md');
    expect(disk.texts.get(`${NEW}/writes/2026-12-22T08-00-00Z.json`)).toBe(`{"run":"${NEW}/runs/1","apply":null}`);
    // The yes of a plugin that did not change still holds: its path is new, its hash is the same.
    expect(disk.texts.get(`${NEW}/plugins/rule.md`)).toBe(RULE);
    expect(disk.texts.get(`${NEW}/plugins-approved.json`)).toBe(APPROVED.replace('.auto-chef', '.marcel'));
  });

  it('is not changed in the data of the store and of the plugins, and in the log of the writes', async () => {
    const disk = diskWith();

    await moveOn(disk)();

    for (const name of ['data/tickets/one.md', 'store/Mailbox/a.md', 'writes.jsonl']) expect(disk.texts.get(`${NEW}/${name}`)).toBe(WORKSPACE[`${OLD}/${name}`] ?? 'no seed');
  });

  it('is counted in the log, with no path and no name of a file', async () => {
    const logger = createLoggerFake();

    await moveOn(diskWith(), { logger })();

    expect(logger.calls).toEqual([{ level: 'info', event: 'workspace.moved', meta: { changed: 4, look: 0 } }]);
  });

  it('moves one time: the next start changes nothing, also when a file names the old folder again', async () => {
    const disk = diskWith();
    await moveOn(disk)();
    disk.texts.set(`${NEW}/memory/profile.md`, 'It was .auto-chef/ before.');
    const before = new Map(disk.texts);

    expect(await moveOn(disk)()).toEqual(DONE);

    expect(disk.texts).toEqual(before);
  });
});

describe('the way back', () => {
  it('has the texts of before of the owner, and none of the state of the program: an old write batch would write again', async () => {
    const disk = diskWith();

    await moveOn(disk)();

    const kept = disk.texts
      .keys()
      .filter((path) => path.startsWith(`${NEW}/archive/`))
      .toArray();
    expect(kept.toSorted((a, b) => a.localeCompare(b))).toEqual(
      ['context/abc.md', 'GO-BACK.md', 'memory/folder-rules.md', 'plugins-off/old.md', 'plugins/tickets.md'].map((name) => `${BACKUP}/${name}`)
    );
    expect(disk.texts.get(`${BACKUP}/plugins/tickets.md`)).toBe(PLUGIN);
    expect(disk.texts.get(PAGE)).toContain('- context/abc.md\n- memory/folder-rules.md\n- plugins/tickets.md\n- plugins-off/old.md\n');
    expect(disk.texts.get(PAGE)).not.toContain('Look at these');
  });

  it('keeps each move apart: a move after a way back copies the newer texts, and the first copies stay', async () => {
    const disk = diskWith();
    await moveOn(disk)();
    // The way back of the page, and a new rule in the old version.
    disk.texts.delete(OLD);
    await disk.folders.rename(NEW, OLD);
    const newer = `${PLUGIN}- A new rule.\n`;
    disk.texts.set(`${OLD}/plugins/tickets.md`, newer);

    const moved = await moveOn(disk, { now: '2026-12-24T09:30:00.000Z' })();

    expect(moved).toEqual(DONE);
    expect(disk.texts.get(NEWS)).toContain('archive/rename-2026-12-24T09-30-00/GO-BACK.md');
    expect(disk.texts.get(`${NEW}/archive/rename-2026-12-24T09-30-00/plugins/tickets.md`)).toBe(newer);
    expect(disk.texts.get(`${BACKUP}/plugins/tickets.md`)).toBe(PLUGIN);
    expect(disk.texts.get(`${NEW}/plugins/tickets.md`)).toBe(newer.replace('.auto-chef', '.marcel'));
  });
});

const look = async (texts: Readonly<Record<string, string>>): Promise<unknown> => {
  const disk = diskWith({ texts });
  await moveOn(disk)();
  const news = await readMoveNews(disk.files, NEW);
  return news?.look;
};

describe('the texts that the owner must look at', () => {
  it('are the ones that still name the old folder: a sentence, or a path into another folder. They stay as they are', async () => {
    const foreign = 'Copy to D:/backup/.auto-chef/x. Never write ".auto-chef" in a mail.';
    const disk = diskWith({ texts: { [`${OLD}/memory/feedback.md`]: foreign } });

    await moveOn(disk)();

    expect(await readMoveNews(disk.files, NEW)).toEqual({ page: PAGE, look: ['memory/feedback.md'] });
    expect(disk.texts.get(`${NEW}/memory/feedback.md`)).toBe(foreign);
    expect(disk.texts.has(`${BACKUP}/memory/feedback.md`)).toBe(false);
    expect(disk.texts.get(PAGE)).toContain('could not read them\n\n- memory/feedback.md\n');
  });

  it('are the ones that are no UTF-8: writing them again would change their letters', async () => {
    const path = `${NEW}/memory/people.md`;
    const disk = diskWith({ texts: { [`${OLD}/memory/people.md`]: 'Ren\u{E9}: .auto-chef/x' }, notText: [path] });

    await moveOn(disk)();

    expect(await readMoveNews(disk.files, NEW)).toEqual({ page: PAGE, look: ['memory/people.md'] });
    expect(disk.texts.get(path)).toBe('Ren\u{E9}: .auto-chef/x');
  });

  it('are the scripts of the approved plugins that name the old folder: the program changes no code', async () => {
    const files = ['tools/export.ts', 'D:/tools/a.ps1', '/opt/b.sh', 'tools/clean.ts', 'tools/gone.ts', '.auto-chef/plugins/x.md'].map((path) => ({ path, hash: 'aa' }));
    const texts = {
      [`${OLD}/plugins-approved.json`]: JSON.stringify({ plugins: [{ name: 'a', files }, { name: 'b', files: files.slice(0, 1) }, { name: 'c' }, 7] }),
      [`${WORK}/tools/export.ts`]: "const out = '.auto-chef/data';",
      'D:/tools/a.ps1': String.raw`$out = "$PWD\.auto-chef\data"`,
      '/opt/b.sh': 'mkdir -p .auto-chef/data',
      [`${WORK}/tools/clean.ts`]: 'x',
    };

    expect(await look(texts)).toEqual(['tools/export.ts', 'D:/tools/a.ps1', '/opt/b.sh']);
    expect(await look({ [`${OLD}/plugins-approved.json`]: 'not JSON' })).toEqual([]);
  });
});

describe('the news of the move', () => {
  it('stays in the workspace until somebody deletes it, whatever command moved the folder', async () => {
    const disk = diskWith();
    await moveOn(disk)();
    await moveOn(disk)();

    expect(await readMoveNews(disk.files, NEW)).toEqual({ page: PAGE, look: [] });
    disk.texts.delete(NEWS);
    await moveOn(disk)();
    expect(await readMoveNews(disk.files, NEW)).toBeUndefined();
  });

  it.each([
    ['no JSON', 'half', undefined],
    ['no page', '{ "look": ["a"] }', undefined],
    ['no list', '{ "page": "archive/x.md", "look": "a" }', { page: `${NEW}/archive/x.md`, look: [] }],
    ['a name that is no text', '{ "page": "archive/x.md", "look": ["a", 7] }', { page: `${NEW}/archive/x.md`, look: ['a'] }],
  ])('is read with care: %s', async (_, text, news) => {
    expect(await readMoveNews(createDiskFake({ texts: { [NEWS]: text } }).files, NEW)).toEqual(news);
  });
});

describe('the file at the old name', () => {
  it('gets its text again when a kill left it empty, and another text stays', async () => {
    const empty = createDiskFake({ texts: { [`${NEW}/memory/profile.md`]: 'A', [OLD]: '' } });
    const other = createDiskFake({ texts: { [`${NEW}/memory/profile.md`]: 'A', [OLD]: 'mine' } });
    const alone = createDiskFake({ texts: { [OLD]: '' } });
    for (const disk of [empty, other, alone]) await moveOn(disk)();

    expect([empty.texts.get(OLD), other.texts.get(OLD), alone.texts.get(OLD)]).toEqual([OLD_HOME_NOTICE, 'mine', '']);
  });

  it('says where the data is, what not to delete, and where the way back is', () => {
    expect(OLD_HOME_NOTICE).toContain('Do not delete that folder: your data is there.');
    expect(OLD_HOME_NOTICE).toContain('Delete this file only when no old scheduled run is left.');
    expect(OLD_HOME_NOTICE).toContain('.marcel/archive/rename-<time>/GO-BACK.md');
  });
});

describe('a workspace with nothing to move', () => {
  it.each([
    ['a new workspace', {}],
    ['a workspace with the new name', { [`${NEW}/memory/profile.md`]: 'A' }],
    ['a workspace that moved before, with the file at the old name', { [`${NEW}/memory/profile.md`]: 'A', [OLD]: OLD_HOME_NOTICE }],
    ['a new workspace with only that file', { [OLD]: OLD_HOME_NOTICE }],
  ])('%s stays as it is', async (_, texts) => {
    const disk = createDiskFake({ texts });

    expect(await moveOn(disk)()).toEqual(DONE);
    expect(Object.fromEntries(disk.texts)).toEqual(texts);
  });

  it('with both folders there, neither changes, and the answer names the old one', async () => {
    const disk = diskWith({ texts: { [`${NEW}/memory/profile.md`]: 'new' } });
    const before = new Map(disk.texts);

    expect(await moveOn(disk)()).toEqual({ ok: true, value: { leftBehind: OLD } });
    expect(disk.texts).toEqual(before);
  });

  it('in the home folder, the sign-in folder ~/.ask-marcel stays', async () => {
    const disk = diskWith({ texts: { [`${WORK}/.ask-marcel/token.json`]: 'secret' } });

    await moveOn(disk)();

    expect(disk.texts.get(`${WORK}/.ask-marcel/token.json`)).toBe('secret');
    expect(disk.texts.has(`${NEW}/memory/profile.md`)).toBe(true);
  });
});
