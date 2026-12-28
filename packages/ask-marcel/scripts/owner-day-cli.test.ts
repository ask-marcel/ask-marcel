import { afterAll, describe, expect, it } from 'bun:test';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { localOf } from '../src/domain/zone-time.ts';

// The program itself on a computer with another zone than the owner.
const MAIN = path.join(import.meta.dir, '..', 'src', 'main.ts');
const TEST_LIMIT = 60_000;
const root = mkdtempSync(path.join(tmpdir(), 'ask-marcel-owner-day-'));
const home = path.join(root, '.marcel');
const OTHERS = Object.entries(process.env).filter(([name]) => name.toUpperCase() !== 'PATH');

afterAll(() => rmSync(root, { recursive: true, force: true }));

const run = (zone: string, ...args: ReadonlyArray<string>): Readonly<Record<string, unknown>> => {
  const env = { ...Object.fromEntries(OTHERS), PATH: '', TZ: zone };
  const { stdout } = Bun.spawnSync([process.execPath, MAIN, ...args, '--workspace', root], { env, stdin: 'ignore', stderr: 'ignore' });
  return JSON.parse(stdout.toString()) as Readonly<Record<string, unknown>>;
};

describe('the program on a computer in another zone', () => {
  it(
    'check gives the day of the owner',
    () => {
      mkdirSync(path.join(home, 'memory'), { recursive: true });
      writeFileSync(path.join(home, 'memory', 'profile.md'), '- Time zone: Asia/Singapore\n');
      const today = localOf(new Date().toISOString(), 'Asia/Singapore').day;

      for (const zone of ['America/Los_Angeles', 'Pacific/Kiritimati']) {
        expect(run(zone, 'check')['ownerNow']).toMatchObject({ day: today, zone: 'Asia/Singapore', zoneSource: 'profile' });
      }
    },
    TEST_LIMIT
  );
});
