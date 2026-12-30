import { afterAll, describe, expect, it } from 'bun:test';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, statSync, symlinkSync, writeFileSync } from 'node:fs';
import { rename, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createBunPlainFiles } from './plain-files-bun.ts';

const root = mkdtempSync(path.join(tmpdir(), 'ask-marcel-plain-files-'));
const plain = createBunPlainFiles();
const at = (...names: ReadonlyArray<string>): string => path.join(root, ...names);
const bytes = (text: string): Uint8Array => new TextEncoder().encode(text);
const isWindows = process.platform === 'win32';

afterAll(() => {
  rmSync(root, { recursive: true, force: true });
});

describe('the plain files of a folder', () => {
  it('are listed with their kind and size, and a link is a link, whatever it leads to', async () => {
    mkdirSync(at('list', 'deep'), { recursive: true });
    writeFileSync(at('list', 'a.md'), 'abc');
    // On Windows a link to a folder needs no right when it is a junction.
    symlinkSync(at('list', 'deep'), at('list', 'to-folder'), 'junction');

    const listed = await plain.list(at('list'));

    expect(listed.ok ? listed.value.toSorted((one, other) => one.name.localeCompare(other.name)) : listed).toMatchObject([
      { name: 'a.md', kind: 'file', size: 3 },
      { name: 'deep', kind: 'folder' },
      { name: 'to-folder', kind: 'link' },
    ]);
  });

  it('are not listed through a link, and a folder that is not there says so', async () => {
    mkdirSync(at('target'));
    symlinkSync(at('target'), at('linked'), 'junction');

    expect(await plain.list(at('linked'))).toMatchObject({ ok: false, error: { kind: 'not-plain' } });
    expect(await plain.list(at('nothing'))).toMatchObject({ ok: false, error: { kind: 'not-found' } });
  });

  // A list that fails on a name that just went away looked like a folder that is not there: a backup then had no memory at all.
  it.skipIf(isWindows)('are all listed while a program saves one of them again and again', async () => {
    mkdirSync(at('busy'));
    for (const name of ['a.md', 'b.md', 'saved.md']) writeFileSync(at('busy', name), 'x');
    const save = async (times: number): Promise<void> => {
      for (let time = 0; time < times; time += 1) {
        // Empty: with a text in it, some disks write it out before each new name, and that can take 50 ms.
        await writeFile(at('busy', 'saved.md.7.tmp'), '');
        await rename(at('busy', 'saved.md.7.tmp'), at('busy', 'saved.md'));
      }
    };
    const saving = save(1500);
    const lists = [];
    for (let time = 0; time < 500; time += 1) lists.push(await plain.list(at('busy')));
    await saving;

    expect(lists.filter((listed) => !listed.ok)).toEqual([]);
    const names = lists.map((listed) => (listed.ok ? listed.value.map(({ name }) => name) : []));
    expect(names.filter((seen) => !seen.includes('a.md') || !seen.includes('b.md'))).toEqual([]);
  });

  it('have a full path with no link in it', async () => {
    mkdirSync(at('real'));
    symlinkSync(at('real'), at('short'), 'junction');

    expect(await plain.realOf(at('short'))).toEqual({ ok: true, value: realpathSync(at('real')).replaceAll('\\', '/') });
    expect(await plain.realOf(at('nowhere'))).toMatchObject({ ok: false, error: { kind: 'not-found' } });
  });
});

describe('the read of a plain file', () => {
  it('gives its bytes, and refuses a file over the limit and a folder', async () => {
    writeFileSync(at('read.md'), 'abc');

    expect(await plain.read(at('read.md'), 3)).toMatchObject({ ok: true, value: bytes('abc') });
    expect(await plain.read(at('read.md'), 2)).toMatchObject({ ok: false, error: { kind: 'too-large' } });
    expect(await plain.read(root, 100)).toMatchObject({ ok: false, error: { kind: 'not-plain' } });
    expect(await plain.read(at('gone.md'), 100)).toMatchObject({ ok: false, error: { kind: 'not-found' } });
  });

  it.skipIf(isWindows)('refuses a link to a file', async () => {
    writeFileSync(at('secret.md'), 'secret');
    symlinkSync(at('secret.md'), at('innocent.md'));

    expect(await plain.read(at('innocent.md'), 100)).toMatchObject({ ok: false, error: { kind: 'not-plain' } });
  });
});

describe('a new file', () => {
  it('gets its folders and its bytes, for this user only', async () => {
    expect(await plain.create(at('new', 'deep', 'a.zip'), bytes('abc'))).toEqual({ ok: true, value: true });
    expect(readFileSync(at('new', 'deep', 'a.zip'), 'utf8')).toBe('abc');
    if (!isWindows) expect(statSync(at('new', 'deep', 'a.zip')).mode & 0o777).toBe(0o600);
  });

  it('is never written over another one: of two at the same time, one is made', async () => {
    const made = await Promise.all(['one', 'two'].map(async (text) => plain.create(at('same.zip'), bytes(text))));

    expect(made.filter(({ ok }) => ok)).toHaveLength(1);
    expect(made.find(({ ok }) => !ok)).toMatchObject({ error: { kind: 'taken' } });
    expect(await plain.create(at('same.zip'), bytes('three'))).toMatchObject({ ok: false, error: { kind: 'taken' } });
    expect(readFileSync(at('same.zip'), 'utf8')).toMatch(/^(?:one|two)$/);
  });

  it('is an error where a file stands in the place of its folder', async () => {
    writeFileSync(at('file'), '');

    expect(await plain.create(at('file', 'a.zip'), bytes('abc'))).toMatchObject({ ok: false, error: { kind: 'write-failed' } });
  });

  // The limit of the shell for the size of a file stands for a full disk: the write stops in the middle.
  it.skipIf(isWindows)('leaves no part of itself when the disk takes only the first bytes', () => {
    const [target, module] = [at('large.zip'), path.join(import.meta.dir, 'plain-files-bun.ts')];
    const script = `import { createBunPlainFiles } from ${JSON.stringify(module)};
      process.on('SIGXFSZ', () => {});
      const made = await createBunPlainFiles().create(${JSON.stringify(target)}, new Uint8Array(5_000_000).fill(7));
      console.log(made.ok ? 'made' : made.error.kind);`;
    const run = Bun.spawnSync(['bash', '-c', 'ulimit -f 100; exec "$0" -e "$1"', process.execPath, script], { stdout: 'pipe', stderr: 'pipe' });

    expect(run.stdout.toString().trim()).toBe('disk-full');
    expect(existsSync(target)).toBe(false);
  });
});
