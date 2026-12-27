import { expect, it } from 'bun:test';
import path from 'node:path';
import packageJson from '../package.json' with { type: 'json' };
import type { Release } from '../src/domain/release-name.ts';
import { isNewer, isTest, releaseOf } from '../src/domain/release-name.ts';
import { releaseInFile } from '../src/domain/release-file.ts';

// `latest.json` tells every installed program which version people can download. It changes after a release is public. The
// same pull request gives package.json the `release` of the next build. A forgotten name would make a program that tells its
// user about itself, again and again.
const announced = releaseInFile(await Bun.file(path.join(import.meta.dir, '..', '..', '..', 'latest.json')).text());
const release = releaseOf(packageJson.release);

it('latest.json has the form that each installed program reads', () => {
  expect(announced).toBeDefined();
});

it('the next build is newer than the version that latest.json names', () => {
  expect(release === undefined ? 'no name' : isNewer(release, announced as Release)).toBe(true);
});

it('a build that is not a test has the version of package.json as its name', () => {
  expect(release !== undefined && (isTest(release) || release === packageJson.version)).toBe(true);
});
