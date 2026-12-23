import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'bun:test';
import { zipStage } from './finish.ts';

describe('the zip of a release', () => {
  // The landing page links to .../releases/latest/download/<name>, which works only with a name that never changes.
  it.each(['win-x64', 'linux-x64', 'macos-arm64'])('has a fixed name with no version for %s, and so has its checksum file', (platform) => {
    const root = mkdtempSync(path.join(tmpdir(), 'ask-marcel-finish-'));
    try {
      const stage = path.join(root, 'ask-marcel');
      const dist = path.join(root, 'dist');
      mkdirSync(path.join(stage, 'bin'), { recursive: true });
      mkdirSync(dist);
      writeFileSync(path.join(stage, 'bin/ask-marcel'), 'program');

      const { sha256 } = zipStage({ stage, dist, platform, program: 'ask-marcel' });

      const name = `ask-marcel-${platform}.zip`;
      expect(readdirSync(dist).toSorted((a, b) => a.localeCompare(b))).toEqual([name, `${name}.sha256`]);
      expect(readFileSync(path.join(dist, `${name}.sha256`), 'utf8')).toBe(`${sha256}  ${name}\n`);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });
});
