import { afterAll, describe, expect, it } from 'bun:test';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { signatureOf } from './package/sign.ts';

// The download script of the skill folder, run by Windows PowerShell with a local source: no network.
const SCRIPT = path.join(import.meta.dir, '..', '..', '..', 'skills', 'ask-marcel-auto-chef', 'get-tools.ps1');
const TOOLS = ['auto-chef'];
const VERSION = '9.8.7';
const ZIP = `ask-marcel-auto-chef-${VERSION}-win-x64.zip`;
const TEST_LIMIT = 120_000;
const root = mkdtempSync(path.join(tmpdir(), 'auto-chef-get-tools-'));
const PIN = { subjectSha256: 'ab'.repeat(32), issuer: 'CN=Test issuer of auto-chef' };

afterAll(() => {
  rmSync(root, { recursive: true, force: true });
});

// A skill folder of the version, as `npx skills` gives it: the text and the script, no bin folder. With
// `pin`, the copy of the script holds that signer, as the script of a release with a certificate does.
const skillFolder = (name: string, pin?: typeof PIN): string => {
  const folder = path.join(root, name, 'ask-marcel-auto-chef');
  mkdirSync(folder, { recursive: true });
  writeFileSync(path.join(folder, 'SKILL.md'), `---\nname: ask-marcel-auto-chef\ndescription: A test.\nmetadata:\n  version: "${VERSION}"\n---\n`);
  const script = readFileSync(SCRIPT, 'utf8');
  const pinned =
    pin === undefined
      ? script
      : script.split("$SignerSubjectSha256 = ''").join(`$SignerSubjectSha256 = '${pin.subjectSha256}'`).split("$SignerIssuer = ''").join(`$SignerIssuer = '${pin.issuer}'`);
  writeFileSync(path.join(folder, 'get-tools.ps1'), pinned);
  return folder;
};

// A release folder with the zip and its .sha256 file. `sum` replaces the true checksum. `exe` is a real program for the
// place of auto-chef.exe: the script never starts it.
const release = (name: string, info: Record<string, unknown>, sum?: string, exe?: string): string => {
  const stage = path.join(root, name, 'stage');
  const bin = path.join(stage, 'ask-marcel-auto-chef', 'bin');
  mkdirSync(bin, { recursive: true });
  for (const tool of TOOLS) writeFileSync(path.join(bin, `${tool}.exe`), exe === undefined ? `not a real ${tool}` : readFileSync(exe));
  writeFileSync(path.join(stage, 'ask-marcel-auto-chef', 'VERSION.json'), JSON.stringify(info));
  const source = path.join(root, name, 'release');
  mkdirSync(source);
  const tar = path.join(process.env['SystemRoot'] ?? String.raw`C:\Windows`, 'System32', 'tar.exe');
  Bun.spawnSync([tar, '-a', '-c', '-f', path.join(source, ZIP), '-C', stage, 'ask-marcel-auto-chef']);
  const hash = new Bun.CryptoHasher('sha256').update(readFileSync(path.join(source, ZIP))).digest('hex');
  writeFileSync(path.join(source, `${ZIP}.sha256`), `${sum ?? hash}  ${ZIP}\n`);
  return source;
};

const getTools = (folder: string, args: ReadonlyArray<string>): { readonly exitCode: number | null; readonly output: string } => {
  const run = Bun.spawnSync(['powershell', '-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', path.join(folder, 'get-tools.ps1'), ...args], { stdout: 'pipe', stderr: 'pipe' });
  return { exitCode: run.exitCode, output: `${run.stdout.toString()}${run.stderr.toString()}` };
};

// Windows PowerShell and the Windows tar exist only on Windows: the Linux runner of CI skips these tests.
describe.skipIf(process.platform !== 'win32')('getting the exe for a skill folder with no bin folder', () => {
  it(
    'a local zip whose checksum matches gives bin and VERSION.json in the destination, with no signer pinned and whatever signer VERSION.json names',
    () => {
      const folder = skillFolder('good');
      const destination = path.join(root, 'good', 'tools', VERSION);
      const info = { version: VERSION, signer: { subjectSha256: 'cd'.repeat(32), thumbprint: 'AB' } };

      const ran = getTools(folder, ['-Source', release('good', info), '-Destination', destination]);

      expect(ran.exitCode).toBe(0);
      expect(ran.output).toContain('SHA-256 ok');
      expect(ran.output).toContain('warning: no signer is pinned in this script, so the exe of this local source is not checked.');
      expect(readdirSync(path.join(destination, 'bin'))).toEqual(['auto-chef.exe']);
      expect(existsSync(path.join(destination, 'VERSION.json'))).toBe(true);
      expect(existsSync(path.join(folder, 'bin'))).toBe(false);
    },
    TEST_LIMIT
  );

  it(
    'a zip whose checksum does not match, a zip of another version, or an exe that the pinned signer did not sign writes nothing',
    () => {
      const cases = [
        { name: 'bad-sum', pin: undefined, source: () => release('bad-sum', { version: VERSION }, '0'.repeat(64)), says: 'the .sha256 file says' },
        { name: 'other-version', pin: undefined, source: () => release('other-version', { version: '1.0.0' }), says: 'the zip holds version 1.0.0' },
        { name: 'not-signed', pin: PIN, source: () => release('not-signed', { version: VERSION }), says: 'is not a valid signature of the pinned signer' },
      ];
      for (const { name, pin, source, says } of cases) {
        const destination = path.join(root, name, 'tools');

        const ran = getTools(skillFolder(name, pin), ['-Source', source(), '-Destination', destination]);

        expect(ran.exitCode).not.toBe(0);
        expect(ran.output).toContain(says);
        expect(existsSync(destination)).toBe(false);
      }
    },
    TEST_LIMIT
  );

  it(
    'an exe with a valid signature is installed only for the pinned subject and the pinned issuer, and no message names the signer',
    () => {
      // A program of Windows that Microsoft signed stands for the signed exe.
      const exe = path.join(process.env['SystemRoot'] ?? String.raw`C:\Windows`, 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
      const { subjectSha256, issuer } = signatureOf(exe);
      const cases = [
        { name: 'signer-ok', pin: { subjectSha256, issuer }, installs: true, says: 'the exe has a valid signature of the pinned signer' },
        { name: 'signer-subject', pin: { subjectSha256: PIN.subjectSha256, issuer }, installs: false, says: '(Valid) is not a valid signature of the pinned signer' },
        { name: 'signer-issuer', pin: { subjectSha256, issuer: PIN.issuer }, installs: false, says: '(Valid) is not a valid signature of the pinned signer' },
      ];
      for (const { name, pin, installs, says } of cases) {
        const destination = path.join(root, name, 'tools');

        const ran = getTools(skillFolder(name, pin), ['-Source', release(name, { version: VERSION }, undefined, exe), '-Destination', destination]);

        // Windows PowerShell wraps a long error: one space for each gap.
        const output = ran.output.replaceAll(/\s+/g, ' ');
        expect([name, ran.exitCode === 0, existsSync(destination)]).toEqual([name, installs, installs]);
        expect(output).toContain(says);
        expect(output).not.toContain('CN=');
        expect(output).not.toContain('Microsoft');
      }
    },
    TEST_LIMIT
  );

  it(
    'with no signer pinned, a download from a GitHub release is refused before any download, also in a dry run',
    () => {
      const runs = [
        { name: 'release', args: [] },
        { name: 'web', args: ['-Source', 'https://example.invalid/releases'] },
        { name: 'release-dry', args: ['-DryRun'] },
      ];
      for (const { name, args } of runs) {
        const destination = path.join(root, name, 'tools');

        const ran = getTools(skillFolder(name), [...args, '-Destination', destination]);

        expect(ran.exitCode).not.toBe(0);
        expect(ran.output).toContain('no signer is pinned in this script, so it downloads nothing from a release');
        expect(ran.output).not.toContain('could not be resolved');
        expect(existsSync(destination)).toBe(false);
      }
    },
    TEST_LIMIT
  );

  it(
    'a dry run with a local source prints the version, the source and the destination, and gets and writes nothing',
    () => {
      const destination = path.join(root, 'dry', 'tools');
      const source = release('dry', { version: VERSION });

      const ran = getTools(skillFolder('dry'), ['-DryRun', '-Source', source, '-Destination', destination]);

      expect(ran.exitCode).toBe(0);
      expect(ran.output).toContain(`get-tools: version ${VERSION}`);
      expect(ran.output).toContain(`get-tools: source ${source}/${ZIP}`);
      expect(ran.output).toContain('dry run, nothing is downloaded and nothing is written');
      expect(existsSync(destination)).toBe(false);
    },
    TEST_LIMIT
  );
});
