import { afterAll, describe, expect, it } from 'bun:test';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createBunFileHashes } from './file-hashes-bun.ts';

const root = mkdtempSync(path.join(tmpdir(), 'ask-marcel-hashes-'));

afterAll(() => {
  rmSync(root, { recursive: true, force: true });
});

describe('the hash of a file on disk', () => {
  it('is the SHA-256 of its bytes, also for bytes that are not a text', async () => {
    writeFileSync(path.join(root, 'a.txt'), 'abc');
    writeFileSync(path.join(root, 'one.exe'), Buffer.from([0xff, 0x00]));
    writeFileSync(path.join(root, 'two.exe'), Buffer.from([0xfe, 0x00]));
    const hashes = createBunFileHashes();

    expect(await hashes.hashOf(path.join(root, 'a.txt'))).toEqual({ ok: true, value: 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad' });
    expect(await hashes.hashOf(path.join(root, 'one.exe'))).not.toEqual(await hashes.hashOf(path.join(root, 'two.exe')));
  });

  it.skipIf(process.platform === 'win32')('a pipe or a device (/dev/stdin) has none: its content can come with no end', async () => {
    const pipe = path.join(root, 'pipe');
    Bun.spawnSync(['mkfifo', pipe]);
    const answer = await createBunFileHashes().hashOf(pipe);

    expect(!answer.ok && answer.error.kind).toBe('not-found');
  });

  it('a file that is not there, and a folder, have none', async () => {
    const [missing, folder] = [await createBunFileHashes().hashOf(path.join(root, 'absent')), await createBunFileHashes().hashOf(root)];

    expect(!missing.ok && missing.error.kind).toBe('not-found');
    expect(folder.ok).toBe(false);
  });
});
