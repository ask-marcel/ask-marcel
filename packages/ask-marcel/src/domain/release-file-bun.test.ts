import { expect, it } from 'bun:test';
import { stepsFor, zipOf } from './release-file.ts';
import type { Release } from './release-name.ts';

it('Ask Marcel from the zip for Bun gets the zip for Bun again, on each computer, and the program from the others', () => {
  for (const [platform, arch] of [
    ['win32', 'x64'],
    ['darwin', 'x64'],
    ['linux', 'arm64'],
  ] as const) {
    expect(zipOf({ platform, arch, isBun: true })).toBe('ask-marcel-bun.zip');
    expect(stepsFor('1.0.2' as Release, { platform, arch, isBun: true })[1]).toStartWith('Download ask-marcel-bun.zip, and do not unzip it.');
  }
  expect(zipOf({ platform: 'win32', arch: 'x64', isBun: false })).toBe('ask-marcel-win-x64.zip');
});
