import { afterAll, expect, it } from 'bun:test';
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

afterAll(() => {
  rmSync(root, { recursive: true, force: true });
});

const pluginOf = (name: string, text: string): void => {
  const script = path.join(root, `${name}.sh`);
  writeFileSync(script, `#!/bin/sh\n${text}\n`);
  chmodSync(script, 0o755);
  writeFileSync(path.join(plugins, `${name}.md`), `---\nkind: script\nrun: ${script}\n---\n## Read\n- A line.\n`);
};
const ticksNow = (): number => (existsSync(ticks) ? readFileSync(ticks, 'utf8').length : 0);

it.skipIf(process.platform === 'win32')(
  'a collect that is stopped stops its plugin with the programs of this one, and starts no other plugin',
  async () => {
    mkdirSync(plugins, { recursive: true });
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
