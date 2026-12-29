import { describe, expect, it } from 'bun:test';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { pluginNameUnsafe } from '../domain/plugin.ts';
import type { Plugin } from '../domain/plugin.ts';
import { createLoggerFake } from '../test-helpers/logger-fake.ts';
import { createCollect } from '../use-cases/collect.ts';
import { createBunFiles } from './files-bun.ts';
import { createBunProcesses } from './processes-bun.ts';

// Three real programs at the same time. They start on a busy Windows machine in some seconds.
const TEST_LIMIT = 60_000;
const STOP_MS = 6000;

// `wait`: waits until the two other programs are there, so it ends only when all three run together. `hang`: starts a child
// that adds to a file for ever, and hangs.
const PROGRAM = `import { appendFileSync, existsSync, writeFileSync } from 'node:fs';
const [name, how, ...others] = process.argv.slice(2);
writeFileSync(name + '.there', '');
if (how === 'child') while (true) { appendFileSync('ticks.txt', '.'); await Bun.sleep(50); }
if (how === 'hang') { Bun.spawn([process.execPath, 'p.ts', 'child', 'child'], { stdio: ['ignore', 'ignore', 'ignore'] }); await Bun.sleep(120000); }
while (!others.every((one) => existsSync(one + '.there'))) await Bun.sleep(20);
writeFileSync(name + '.txt', 'done');`;

const script = (name: string, ...rest: ReadonlyArray<string>): Plugin => ({
  name: pluginNameUnsafe(name),
  kind: 'script',
  rules: '',
  run: ['bun', 'p.ts', name, ...rest].join(' '),
  sideBySide: name,
});

describe('three real programs side by side', () => {
  it(
    'run together, and a stop of one at its time limit ends its child too and leaves the others alone',
    async () => {
      const folder = mkdtempSync(path.join(tmpdir(), 'ask-marcel-three-'));
      const home = path.join(folder, '.marcel');
      try {
        mkdirSync(path.join(home, 'store', 'Sites'), { recursive: true });
        writeFileSync(path.join(folder, 'p.ts'), PROGRAM);
        // No sync tool is started here: the store update is a program that ends at once. A plugin gets a short time limit.
        const real = createBunProcesses((program) => (program === 'bun' ? [process.execPath] : [process.execPath, '-e', '0', '--']));
        const processes = {
          ...real,
          run: async (command: ReadonlyArray<string>, options: Parameters<typeof real.run>[1]) =>
            real.run(command, { ...options, timeoutMs: STOP_MS * (command.includes('hang') ? 1 : 5) }),
        };
        const places = { store: path.join(home, 'store'), workspace: folder, marker: path.join(home, 'store-sync.json'), home };
        const collect = createCollect({ files: createBunFiles(), processes, clock: { now: () => new Date() }, logger: createLoggerFake(), ...places });
        const summary = await collect([script('one', 'wait', 'two', 'hung'), script('two', 'wait', 'one', 'hung'), script('hung', 'hang')]);
        const rows = summary.ok ? summary.value.sources.slice(1) : [];
        expect(rows.map(({ source, status }) => `${source} ${status}`)).toEqual(['one done', 'two done', 'hung failed']);
        expect(['one', 'two'].map((name) => existsSync(path.join(folder, `${name}.txt`)))).toEqual([true, true]);
        const ticks = (): number => readFileSync(path.join(folder, 'ticks.txt'), 'utf8').length;
        const atStop = ticks();
        await Bun.sleep(500);
        expect(atStop).toBeGreaterThan(0);
        expect(ticks()).toBe(atStop);
      } finally {
        rmSync(folder, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
      }
    },
    TEST_LIMIT
  );
});
