import { expect, it } from 'bun:test';
import { mkdtemp, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';

// A limit of no bytes for a new file stands for a full disk: the name of the file comes, and its text does not. Windows has no such limit.
it.skipIf(process.platform === 'win32')('a lock whose text cannot be written leaves no empty file, which would stop the next starts', async () => {
  const folder = await mkdtemp(path.join(tmpdir(), 'ask-marcel-claim-'));
  const code = `const { createBunFolderMove } = await import(${JSON.stringify(path.join(import.meta.dir, 'folder-move-bun.ts'))});
    const claimed = await createBunFolderMove().claim(${JSON.stringify(path.join(folder, 'items.lock'))}, 'text');
    process.exitCode = claimed.ok ? 1 : 42;`;
  const child = Bun.spawn(['bash', '-c', 'trap "" XFSZ; ulimit -f 0; exec "$0" -e "$1"', process.execPath, code], { stdout: 'ignore', stderr: 'ignore' });
  const exitCode = await child.exited;
  const names = await readdir(folder);
  await rm(folder, { recursive: true, force: true });

  expect([exitCode, names]).toEqual([42, []]);
});
