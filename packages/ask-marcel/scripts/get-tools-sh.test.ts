import { afterAll, describe, expect, it } from 'bun:test';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { zipFolder } from './package/zip.ts';

// The download script of the skill folder for Linux and Mac, run by bash with a local source: no network. The zips
// come from the zip writer of the build, so the test also covers the program mode that the zip carries.
const SCRIPT = path.join(import.meta.dir, '..', '..', '..', 'skills', 'ask-marcel-auto-chef', 'get-tools.sh');
const VERSION = '9.8.7';
const zipName = (platform: string): string => `ask-marcel-auto-chef-${VERSION}-${platform}.zip`;
const TEST_LIMIT = 60_000;
const root = mkdtempSync(path.join(tmpdir(), 'auto-chef-get-tools-sh-'));
const NO_RELEASE = 'these zips have no signature that this script can check, so it downloads nothing from a release';

afterAll(() => {
  rmSync(root, { recursive: true, force: true });
});

// A skill folder of the version, as `npx skills` gives it: the text and the script, no bin folder.
const skillFolder = (name: string): string => {
  const folder = path.join(root, name, 'ask-marcel-auto-chef');
  mkdirSync(folder, { recursive: true });
  writeFileSync(path.join(folder, 'SKILL.md'), `---\nname: ask-marcel-auto-chef\ndescription: A test.\nmetadata:\n  version: "${VERSION}"\n---\n`);
  copyFileSync(SCRIPT, path.join(folder, 'get-tools.sh'));
  return folder;
};

type Release = { readonly platform?: string; readonly version?: string; readonly program?: string; readonly sum?: string };

// A release folder with the zip of a platform and its .sha256 file. `sum` replaces the true checksum.
const release = (name: string, options: Release = {}): string => {
  const platform = options.platform ?? 'linux-x64';
  const program = options.program ?? 'auto-chef';
  const stage = path.join(root, name, 'stage');
  mkdirSync(path.join(stage, 'ask-marcel-auto-chef', 'bin'), { recursive: true });
  writeFileSync(path.join(stage, 'ask-marcel-auto-chef', 'bin', program), '#!/bin/sh\necho not a real auto-chef\n');
  writeFileSync(
    path.join(stage, 'ask-marcel-auto-chef', 'VERSION.json'),
    JSON.stringify({ name: 'ask-marcel-auto-chef', version: options.version ?? VERSION, tools: { decant: { version: '1.0.0' } } })
  );
  const source = path.join(root, name, 'release');
  mkdirSync(source);
  const zip = zipFolder({ parent: stage, top: 'ask-marcel-auto-chef', zip: path.join(source, zipName(platform)), executables: [`bin/${program}`], at: new Date() });
  const hash = new Bun.CryptoHasher('sha256').update(readFileSync(zip)).digest('hex');
  writeFileSync(`${zip}.sha256`, `${options.sum ?? hash}  ${zipName(platform)}\n`);
  return source;
};

const getTools = (folder: string, args: ReadonlyArray<string>): { readonly exitCode: number | null; readonly output: string } => {
  const run = Bun.spawnSync(['bash', path.join(folder, 'get-tools.sh'), ...args], { stdout: 'pipe', stderr: 'pipe' });
  return { exitCode: run.exitCode, output: `${run.stdout.toString()}${run.stderr.toString()}` };
};

describe('getting the program for a skill folder with no bin folder, on Linux and Mac', () => {
  it(
    'a local zip whose checksum matches gives bin and VERSION.json in the destination, and the program can start',
    () => {
      const folder = skillFolder('good');
      const destination = path.join(root, 'good', 'tools', VERSION);

      const ran = getTools(folder, ['--platform', 'linux-x64', '--source', release('good'), '--destination', destination]);

      expect(ran.exitCode).toBe(0);
      expect(ran.output).toContain('SHA-256 ok');
      expect(ran.output).toContain('warning: these zips have no signature, so the program of this local source is not checked.');
      expect(ran.output).toContain(`get-tools: done. auto-chef is ${destination}/bin/auto-chef`);
      expect(readdirSync(path.join(destination, 'bin'))).toEqual(['auto-chef']);
      expect(existsSync(path.join(destination, 'VERSION.json'))).toBe(true);
      expect(existsSync(path.join(folder, 'bin'))).toBe(false);
      // Windows has no executable mark: the mode is checked on Linux and Mac only.
      if (process.platform !== 'win32') expect(statSync(path.join(destination, 'bin', 'auto-chef')).mode & 0o111).toBe(0o111);
    },
    TEST_LIMIT
  );

  it(
    'the Mac zip is the one of macos-arm64, and the quarantine step does not stop the script',
    () => {
      const destination = path.join(root, 'mac', 'tools');

      const ran = getTools(skillFolder('mac'), ['--platform', 'macos-arm64', '--source', release('mac', { platform: 'macos-arm64' }), '--destination', destination]);

      expect(ran.exitCode).toBe(0);
      expect(ran.output).toContain(`/${zipName('macos-arm64')}`);
      expect(readdirSync(path.join(destination, 'bin'))).toEqual(['auto-chef']);
    },
    TEST_LIMIT
  );

  it(
    'a zip whose checksum does not match, a zip of another version, or a zip with no bin/auto-chef writes nothing',
    () => {
      const cases = [
        { name: 'bad-sum', options: { sum: '0'.repeat(64) }, says: 'the .sha256 file says' },
        { name: 'other-version', options: { version: '1.0.0' }, says: 'the zip holds version 1.0.0' },
        // Not auto-chef.exe: the bash of Git for Windows finds `auto-chef` when only `auto-chef.exe` is there.
        { name: 'no-program', options: { program: 'other-program' }, says: 'the zip has no bin/auto-chef' },
      ];
      for (const { name, options, says } of cases) {
        const destination = path.join(root, name, 'tools');

        const ran = getTools(skillFolder(name), ['--platform', 'linux-x64', '--source', release(name, options), '--destination', destination]);

        expect(ran.exitCode).not.toBe(0);
        expect(ran.output).toContain(says);
        expect(ran.output).toContain('Nothing is written.');
        expect(existsSync(destination)).toBe(false);
      }
    },
    TEST_LIMIT
  );

  it(
    'with no local source, or with a web address, the script downloads nothing, also in a dry run',
    () => {
      const runs = [
        { name: 'release', args: [] },
        { name: 'web', args: ['--source', 'https://example.invalid/releases'] },
        { name: 'release-dry', args: ['--dry-run'] },
      ];
      for (const { name, args } of runs) {
        const destination = path.join(root, name, 'tools');

        const ran = getTools(skillFolder(name), ['--platform', 'linux-x64', ...args, '--destination', destination]);

        expect(ran.exitCode).not.toBe(0);
        expect(ran.output).toContain(NO_RELEASE);
        expect(existsSync(destination)).toBe(false);
      }
    },
    TEST_LIMIT
  );

  it(
    'a dry run with a local source prints the version, the source and the destination, and gets and writes nothing',
    () => {
      const destination = path.join(root, 'dry', 'tools');
      const source = release('dry');

      const ran = getTools(skillFolder('dry'), ['--platform', 'linux-x64', '--dry-run', '--source', source, '--destination', destination]);

      expect(ran.exitCode).toBe(0);
      expect(ran.output).toContain(`get-tools: version ${VERSION}`);
      expect(ran.output).toContain(`get-tools: source ${source}/${zipName('linux-x64')}`);
      expect(ran.output).toContain(`get-tools: destination ${destination}`);
      expect(ran.output).toContain('dry run, nothing is read and nothing is written');
      expect(existsSync(destination)).toBe(false);
    },
    TEST_LIMIT
  );

  it(
    'the Windows zip and an unknown option are refused with the reason',
    () => {
      const folder = skillFolder('refused');

      const windows = getTools(folder, ['--platform', 'win-x64', '--source', root]);
      const unknown = getTools(folder, ['--platform', 'linux-x64', '--force']);

      expect(windows.exitCode).not.toBe(0);
      expect(windows.output).toContain('get-tools: this script is for linux-x64 and macos-arm64. On Windows, use get-tools.ps1.');
      expect(unknown.exitCode).not.toBe(0);
      expect(unknown.output).toContain('get-tools: unknown option --force');
    },
    TEST_LIMIT
  );
});
