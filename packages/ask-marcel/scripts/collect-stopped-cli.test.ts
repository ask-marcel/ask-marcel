import { afterAll, beforeEach, expect, it } from 'bun:test';
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

// The program itself: a collect that another program stops leaves no plugin that goes on. An empty home and a PATH of a few programs:
// no tool of Ask Marcel starts, and nothing signs in.
const MAIN = path.join(import.meta.dir, '..', 'src', 'main.ts');
const TEST_LIMIT = 60_000;
const root = mkdtempSync(path.join(tmpdir(), 'ask-marcel-collect-stopped-'));
const [plugins, ticks, starts] = [path.join(root, '.marcel', 'plugins'), path.join(root, 'ticks.txt'), path.join(root, 'starts.txt')];
const OTHERS = Object.entries(process.env).filter(([name]) => name !== 'HOME');
const ENV = { ...Object.fromEntries(OTHERS), PATH: '/usr/bin:/bin', HOME: root, ASKMARCEL_TOKEN_COMMAND: '/bin/false' };

// The tests run in any order, so none finds the plugins or the files of another.
beforeEach(() => {
  rmSync(root, { recursive: true, force: true });
  mkdirSync(plugins, { recursive: true });
});
afterAll(() => {
  rmSync(root, { recursive: true, force: true });
});

const pluginOf = (name: string, text: string, word?: string): void => {
  const script = path.join(root, `${name}.sh`);
  writeFileSync(script, `#!/bin/sh\n${text}\n`);
  chmodSync(script, 0o755);
  const beside = word === undefined ? '' : `side_by_side: ${word}\n`;
  writeFileSync(path.join(plugins, `${name}.md`), `---\nkind: script\nrun: ${script}\n${beside}---\n## Read\n- A line.\n`);
};
const ticksNow = (): number => (existsSync(ticks) ? readFileSync(ticks, 'utf8').length : 0);

it.skipIf(process.platform === 'win32')(
  'a collect that is stopped stops its plugin with the programs of this one, and starts no other plugin',
  async () => {
    // Two equal plugins, because the disk can list them in any order. The loop is a child of the script, for one minute at most.
    for (const name of ['one', 'two']) {
      pluginOf(name, `echo ${name} >> "${starts}"\nsh -c 'n=0; while [ $n -lt 600 ]; do printf . >> "${ticks}"; sleep 0.1; n=$((n+1)); done'\necho end`);
      Bun.spawnSync([process.execPath, MAIN, 'plugins', 'approve', name, '--workspace', root], { env: ENV });
    }

    const collect = Bun.spawn([process.execPath, MAIN, 'collect', '--workspace', root], { env: ENV, stdin: 'ignore', stdout: 'ignore', stderr: 'ignore' });
    while (ticksNow() === 0) await Bun.sleep(50);
    collect.kill('SIGTERM');
    await collect.exited;

    const left = ticksNow();
    await Bun.sleep(1000);
    expect(ticksNow()).toBe(left);
    expect(readFileSync(starts, 'utf8').trim().split('\n')).toHaveLength(1);
    expect(collect.signalCode).toBe('SIGTERM');
  },
  TEST_LIMIT
);

it.skipIf(process.platform === 'win32')(
  'a collect that is stopped while plugins run side by side stops each of them, and starts not the one that waits for its turn',
  async () => {
    const fileOf = (name: string): string => path.join(root, `${name}-ticks.txt`);
    const sizeOf = (name: string): number => (existsSync(fileOf(name)) ? readFileSync(fileOf(name), 'utf8').length : 0);
    const loopOf = (name: string): string =>
      `echo ${name} >> "${starts}"\nsh -c 'n=0; while [ $n -lt 600 ]; do printf . >> "${fileOf(name)}"; sleep 0.1; n=$((n+1)); done'\necho end`;
    // Two plugins run at the same time. The third one has the word of the second, so it waits for it.
    const words = { alone: undefined, 'crm-1': 'crm', 'crm-2': 'crm' };
    for (const [name, word] of Object.entries(words)) pluginOf(name, loopOf(name), word);
    Bun.spawnSync([process.execPath, MAIN, 'plugins', 'approve', ...Object.keys(words), '--workspace', root], { env: ENV });

    const collect = Bun.spawn([process.execPath, MAIN, 'collect', '--workspace', root], { env: ENV, stdin: 'ignore', stdout: 'ignore', stderr: 'ignore' });
    while (sizeOf('alone') === 0 || sizeOf('crm-1') === 0) await Bun.sleep(50);
    collect.kill('SIGTERM');
    await collect.exited;

    const sizes = Object.keys(words).map((name) => sizeOf(name));
    await Bun.sleep(1000);
    expect(Object.keys(words).map((name) => sizeOf(name))).toEqual(sizes);
    expect(new Set(readFileSync(starts, 'utf8').trim().split('\n'))).toEqual(new Set(['alone', 'crm-1']));
    expect(collect.signalCode).toBe('SIGTERM');
  },
  TEST_LIMIT
);
