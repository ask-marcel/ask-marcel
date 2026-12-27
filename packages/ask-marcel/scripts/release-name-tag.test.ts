import { afterAll, expect, it } from 'bun:test';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { SCRIPTS } from './scratch-repo.ts';

const folder = mkdtempSync(path.join(tmpdir(), 'ask-marcel-release-name-'));
afterAll(() => {
  rmSync(folder, { recursive: true, force: true });
});

// The first line of the refusal. The folder has no git, so a release with the right name stops later, at its tag.
const refusal = async (release: string, tag: string): Promise<string> => {
  await Bun.write(path.join(folder, 'package.json'), `{\n  "name": "test",\n  "version": "0.1.0",\n  "release": "${release}",\n  "type": "module"\n}\n`);
  await Bun.write(path.join(folder, 'CHANGELOG.md'), '# Changelog\n\n## 0.1.0\n\n- New.\n');
  const run = Bun.spawnSync(['bash', path.join(SCRIPTS, 'check-release-tag.sh').replaceAll('\\', '/'), tag], { cwd: folder, stdout: 'pipe', stderr: 'pipe' });
  return run.stderr.toString().split('\n', 1)[0] ?? '';
};

it('a release has no name of a test version in it: its users would hear about a "newer" one at once', async () => {
  expect(await refusal('test-2', 'v0.1.0')).toBe('check-release-tag: package.json names the release "test-2", but the tag is v0.1.0: the release must be "0.1.0".');
  expect(await refusal('0.1.0', 'v0.1.0')).not.toContain('names the release');
  expect(await refusal('test-2', '--rehearsal')).toContain('a rehearsal of version 0.1.0');
});
