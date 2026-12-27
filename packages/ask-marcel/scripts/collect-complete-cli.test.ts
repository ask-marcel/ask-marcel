import { afterAll, expect, it } from 'bun:test';
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

// The program itself: src/main.ts gives `--complete` to the collect. With an empty home and a PATH of one folder, the only tool that
// starts is the stand-in of the sync tool.
const MAIN = path.join(import.meta.dir, '..', 'src', 'main.ts');
const TEST_LIMIT = 60_000;
const root = mkdtempSync(path.join(tmpdir(), 'ask-marcel-collect-complete-'));
const [store, tools, calls] = [path.join(root, '.marcel', 'store'), path.join(root, 'tools'), path.join(root, 'calls.txt')];
const OTHERS = Object.entries(process.env).filter(([name]) => !['PATH', 'HOME', 'USERPROFILE'].includes(name.toUpperCase()));
const ENV = { ...Object.fromEntries(OTHERS), PATH: tools, HOME: root, USERPROFILE: root };

afterAll(() => {
  rmSync(root, { recursive: true, force: true });
});

// The updates that a collect asks the sync tool for. The stand-in writes no end of its run, so a complete update follows a small one.
const updatesOf = (...flags: ReadonlyArray<string>): ReadonlyArray<string> => {
  writeFileSync(calls, '');
  Bun.spawnSync([process.execPath, MAIN, 'collect', ...flags, '--workspace', root], { env: ENV, stdin: 'ignore', stdout: 'ignore', stderr: 'ignore' });
  const updates = readFileSync(calls, 'utf8')
    .split('\n')
    .filter((line) => line.startsWith('update '));
  return updates.map((line) => (line.includes('--only') ? 'small' : 'complete'));
};

// The stand-in is a shell script.
it.skipIf(process.platform === 'win32')(
  'collect --complete asks for every source at once, also when the copy is fresh',
  () => {
    for (const folder of [tools, path.join(store, 'Mailbox', '_meta')]) mkdirSync(folder, { recursive: true });
    const tool = path.join(tools, 'ask-marcel-office-sync');
    writeFileSync(tool, `#!/bin/sh\necho "$*" >> '${calls}'\n`);
    chmodSync(tool, 0o755);
    writeFileSync(path.join(store, 'Mailbox', '_meta', 'messages.jsonl'), '');
    const at = new Date(Date.now() - 1_800_000).toISOString();
    writeFileSync(path.join(store, '.last-update.json'), JSON.stringify({ at, last_run: at }));

    expect(updatesOf()).toEqual(['small', 'complete']);
    expect(updatesOf('--complete')).toEqual(['complete']);
  },
  TEST_LIMIT
);
