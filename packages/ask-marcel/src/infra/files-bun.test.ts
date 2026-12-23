import { afterAll, describe, expect, it } from 'bun:test';
import { mkdirSync, mkdtempSync, readdirSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createBunFiles } from './files-bun.ts';

// A write goes to a temporary file and a rename. On a busy Windows machine the disk can take seconds, as a child process can.
const DISK_LIMIT = 60_000;

const root = mkdtempSync(path.join(tmpdir(), 'ask-marcel-'));
mkdirSync(path.join(root, 'plugins', 'archive'), { recursive: true });
writeFileSync(path.join(root, 'plugins', 'tickets.md'), '---\nname: tickets\n---\n');
writeFileSync(path.join(root, 'plugins', 'transcripts.md'), '---\nname: transcripts\n---\n');

afterAll(() => {
  rmSync(root, { recursive: true, force: true });
});

describe('reading the workspace from disk', () => {
  it('a file on disk is read back as text, and a file that is not there is reported as not found', async () => {
    const files = createBunFiles();

    expect(await files.readText(path.join(root, 'plugins', 'tickets.md'))).toEqual({ ok: true, value: '---\nname: tickets\n---\n' });

    const missing = await files.readText(path.join(root, 'plugins', 'absent.md'));

    expect(!missing.ok && missing.error.kind).toBe('not-found');
  });

  it('listing a folder gives its file names without its subfolders, and a folder that is not there is reported as not found', async () => {
    const files = createBunFiles();

    const listed = await files.listFileNames(path.join(root, 'plugins'));

    expect(listed.ok && [...listed.value].toSorted((a, b) => a.localeCompare(b))).toEqual(['tickets.md', 'transcripts.md']);

    const missing = await files.listFileNames(path.join(root, 'absent'));

    expect(!missing.ok && missing.error.kind).toBe('not-found');
  });

  it('a folder that is there exists and a missing one does not, and a path that cannot be listed as a folder is reported as read-failed, not as not found', async () => {
    const files = createBunFiles();

    expect(await files.exists(path.join(root, 'plugins'))).toEqual({ ok: true, value: true });
    expect(await files.exists(path.join(root, 'absent'))).toEqual({ ok: true, value: false });

    const notFolder = await files.listFileNames(path.join(root, 'plugins', 'tickets.md'));

    expect(!notFolder.ok && notFolder.error.kind).toBe('read-failed');
  });

  it(
    'a text file is written with its folders, a second write replaces it with no temporary file left, and a write under a file is reported as write-failed',
    async () => {
      const files = createBunFiles();
      const target = path.join(root, 'runs', '2026-11-17T08-00-00Z', 'digest.md');

      expect(await files.writeText(target, '# Changes\n')).toEqual({ ok: true, value: true });
      expect(await files.writeText(target, '# Changes since today\n')).toEqual({ ok: true, value: true });
      expect(await files.readText(target)).toEqual({ ok: true, value: '# Changes since today\n' });
      expect(readdirSync(path.dirname(target))).toEqual(['digest.md']);

      const underFile = await files.writeText(path.join(root, 'plugins', 'tickets.md', 'digest.md'), 'text');

      expect(!underFile.ok && underFile.error.kind).toBe('write-failed');
    },
    DISK_LIMIT
  );

  it(
    'the entries of a folder are listed with their kind and their last change in UTC, and a folder is removed with all that it holds',
    async () => {
      const files = createBunFiles();
      const runs = path.join(root, 'runs-to-tidy');
      mkdirSync(path.join(runs, '2026-11-15T08-00-00Z'), { recursive: true });
      writeFileSync(path.join(runs, '2026-11-15T08-00-00Z', 'digest.md'), '# Changes');
      writeFileSync(path.join(runs, 'notes.txt'), 'notes');
      utimesSync(path.join(runs, 'notes.txt'), new Date('2026-11-10T08:00:00Z'), new Date('2026-11-10T08:00:00Z'));

      const listed = await files.listEntries(runs);

      expect(listed.ok && listed.value.find((entry) => entry.name === 'notes.txt')).toEqual({ name: 'notes.txt', isFolder: false, modifiedAt: '2026-11-10T08:00:00.000Z' });
      expect(listed.ok && listed.value.find((entry) => entry.name === '2026-11-15T08-00-00Z')?.isFolder).toBe(true);

      expect(await files.remove(path.join(runs, '2026-11-15T08-00-00Z'))).toEqual({ ok: true, value: true });
      expect(readdirSync(runs)).toEqual(['notes.txt']);

      const missing = await files.listEntries(path.join(root, 'absent'));

      expect(!missing.ok && missing.error.kind).toBe('not-found');
    },
    DISK_LIMIT
  );

  it('the bytes of a folder add each file in it and in its subfolders, and a folder that is not there is not found', async () => {
    const folder = path.join(root, 'sized');
    mkdirSync(path.join(folder, 'Mailbox', 'threads'), { recursive: true });
    writeFileSync(path.join(folder, '.sync-settings.json'), 'x'.repeat(10));
    writeFileSync(path.join(folder, 'Mailbox', 'threads', 'a.md'), 'y'.repeat(1000));
    writeFileSync(path.join(folder, 'Mailbox', 'b.pdf'), 'z'.repeat(24));
    const files = createBunFiles();

    expect(await files.folderBytes(folder)).toEqual({ ok: true, value: 1034 });
    expect(await files.folderBytes(path.join(root, 'no-such-folder'))).toMatchObject({ ok: false, error: { kind: 'not-found' } });
  });
});

describe('reading a file that a Windows shell wrote', () => {
  it('a text with a byte order mark (UTF-8, or the UTF-16 of the ">" of Windows PowerShell 5.1) is read with no mark, as JSON reads it', async () => {
    const text = '{"source":"décomptes"}';
    const utf16 = Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from(text, 'utf16le')]);
    const utf8 = Buffer.concat([Buffer.from([0xef, 0xbb, 0xbf]), Buffer.from(text, 'utf8')]);

    for (const [name, bytes] of [
      ['utf16.json', utf16],
      ['utf8.json', utf8],
    ] as const) {
      writeFileSync(path.join(root, name), bytes);
      expect(await createBunFiles().readText(path.join(root, name))).toEqual({ ok: true, value: text });
    }
  });
});
