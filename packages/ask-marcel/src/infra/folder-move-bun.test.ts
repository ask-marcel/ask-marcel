import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterAll, describe, expect, it } from 'bun:test';
import { createBunFolderMove } from './folder-move-bun.ts';

const root = mkdtempSync(path.join(tmpdir(), 'ask-marcel-folder-move-'));
const folders = createBunFolderMove();

afterAll(() => {
  rmSync(root, { recursive: true, force: true });
});

describe('the rename of a folder on the disk', () => {
  it('gives the folder and all in it the new path', async () => {
    const [from, to] = [path.join(root, 'from'), path.join(root, 'to')];
    mkdirSync(path.join(from, 'deep'), { recursive: true });
    writeFileSync(path.join(from, 'deep', 'a.md'), 'text');

    expect(await folders.rename(from, to)).toEqual({ ok: true, value: true });
    expect(readFileSync(path.join(to, 'deep', 'a.md'), 'utf8')).toBe('text');
  });

  it('never replaces what is at the new path, an empty folder too', async () => {
    const [from, to] = [path.join(root, 'full'), path.join(root, 'empty')];
    mkdirSync(from);
    mkdirSync(to);

    expect(await folders.rename(from, to)).toMatchObject({ ok: false, error: { kind: 'taken' } });
  });

  it('says that the folder is gone, when another start renamed it first', async () => {
    expect(await folders.rename(path.join(root, 'nothing'), path.join(root, 'new'))).toMatchObject({ ok: false, error: { kind: 'gone' } });
  });
});

describe('the lock file of a move', () => {
  it('goes to one of two starts, and the text of the first stays', async () => {
    const lock = path.join(root, 'lock');

    const claims = await Promise.all([folders.claim(lock, 'one'), folders.claim(lock, 'one')]);

    expect(claims.filter((claim) => claim.ok)).toHaveLength(1);
    expect(claims.find((claim) => !claim.ok)).toMatchObject({ error: { kind: 'taken' } });
    expect(readFileSync(lock, 'utf8')).toBe('one');
  });

  it('is an error of another kind when a file stands where its folder must be', async () => {
    const file = path.join(root, 'file');
    writeFileSync(file, '');

    expect(await folders.claim(path.join(file, 'lock'), 'x')).toMatchObject({ ok: false, error: { kind: 'failed' } });
  });

  it('waits for the time that it gets', async () => {
    const start = performance.now();
    await folders.wait(30);

    expect(performance.now() - start).toBeGreaterThan(25);
  });
});

describe('what is at a path', () => {
  it('is a file, a folder or nothing', async () => {
    writeFileSync(path.join(root, 'one'), '');

    expect(await Promise.all([root, path.join(root, 'one'), path.join(root, 'none')].map(async (target) => folders.kindOf(target)))).toEqual([
      { ok: true, value: 'folder' },
      { ok: true, value: 'file' },
      { ok: true, value: 'none' },
    ]);
    expect(await folders.kindOf(path.join(root, 'one', 'below'))).toMatchObject({ ok: false, error: { kind: 'failed' } });
  });

  it('has the time of its last change', async () => {
    const file = path.join(root, 'aged');
    writeFileSync(file, '');
    utimesSync(file, new Date('2026-12-01T00:00:00.000Z'), new Date('2026-12-02T00:00:00.000Z'));

    expect(await folders.modifiedAt(file)).toEqual({ ok: true, value: '2026-12-02T00:00:00.000Z' });
    expect(await folders.modifiedAt(path.join(root, 'none'))).toMatchObject({ ok: false, error: { kind: 'gone' } });
  });
});

describe('a text that must stay the same byte for byte', () => {
  it('is read with its byte order mark, and a text that is no UTF-8 is not read at all', async () => {
    const [mark, windows] = [path.join(root, 'mark.md'), path.join(root, 'windows.md')];
    writeFileSync(mark, Buffer.from([0xef, 0xbb, 0xbf, 0x41]));
    writeFileSync(windows, Buffer.from([0x52, 0x65, 0x6e, 0xe9]));

    expect(await folders.readUtf8(mark)).toEqual({ ok: true, value: '\u{FEFF}A' });
    expect(await folders.readUtf8(windows)).toMatchObject({ ok: false, error: { kind: 'not-text' } });
    expect(await folders.readUtf8(path.join(root, 'none'))).toMatchObject({ ok: false, error: { kind: 'gone' } });
  });

  it('is copied into a new folder, one time, with no other file beside it', async () => {
    const [from, to] = [path.join(root, 'windows-1252.md'), path.join(root, 'backup', 'deep', 'a.md')];
    const bytes = Buffer.from([0x52, 0x65, 0x6e, 0xe9, 0x0d, 0x0a]);
    writeFileSync(from, bytes);

    expect(await folders.copy(from, to)).toEqual({ ok: true, value: true });
    writeFileSync(from, 'changed');

    expect(await folders.copy(from, to)).toMatchObject({ ok: false, error: { kind: 'taken' } });
    expect(readFileSync(to).equals(bytes)).toBe(true);
    expect(readdirSync(path.dirname(to))).toEqual(['a.md']);
  });
});
