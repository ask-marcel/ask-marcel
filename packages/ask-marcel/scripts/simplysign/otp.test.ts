import { describe, expect, it } from 'bun:test';
import { tmpdir } from 'node:os';
import path from 'node:path';

// otp.ps1 runs in PowerShell 7 (the Linux runner of CI has it) or in Windows PowerShell. No real secret is here: the
// keys are the test keys of RFC 6238, appendix B.
const SCRIPT = path.join(import.meta.dir, 'otp.ps1');
const SHELL = Bun.which('pwsh') ?? Bun.which('powershell');
const TEST_LIMIT = 120_000;

const BASE32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
const base32 = (text: string): string => {
  const bits = Array.from(Buffer.from(text, 'ascii'), (byte) => byte.toString(2).padStart(8, '0')).join('');
  return (bits.match(/.{1,5}/g) ?? []).map((five) => BASE32[Number.parseInt(five.padEnd(5, '0'), 2)] ?? '').join('');
};
const KEY = '1234567890'.repeat(7);
const SHORT_KEY = base32(KEY.slice(0, 10));
const otpauth = (algorithm: string, length: number, digits = 8): string =>
  `otpauth://totp/Test%20user?secret=${base32(KEY.slice(0, length))}&issuer=Test&algorithm=${algorithm}&digits=${digits}&period=30`;

const quoted = (text: string): string => `'${text.replaceAll("'", "''")}'`;
const run = (body: string): { readonly exitCode: number | null; readonly output: string } => {
  const script = `$ErrorActionPreference = 'Stop'; . ${quoted(SCRIPT)}; ${body}`;
  const ran = Bun.spawnSync([SHELL ?? 'pwsh', '-NoProfile', '-NonInteractive', '-Command', script], { stdout: 'pipe', stderr: 'pipe' });
  return { exitCode: ran.exitCode, output: `${ran.stdout.toString()}${ran.stderr.toString()}`.trim() };
};

// One script of this folder, with no environment of this machine except what PowerShell needs to start. PowerShell 7
// wraps a long error and puts a bar before each line, so the output comes back with one space for each such gap.
const runScript = (name: string, env: Readonly<Record<string, string>>): { readonly exitCode: number | null; readonly output: string } => {
  const base = Object.fromEntries(['PATH', 'SystemRoot', 'HOME', 'USERPROFILE'].flatMap((key) => (process.env[key] === undefined ? [] : [[key, process.env[key]]])));
  const command = [SHELL ?? 'pwsh', '-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', path.join(import.meta.dir, name)];
  const ran = Bun.spawnSync(command, { cwd: tmpdir(), env: { ...base, NO_COLOR: '1', ...env }, stdout: 'pipe', stderr: 'pipe' });
  return { exitCode: ran.exitCode, output: `${ran.stdout.toString()}${ran.stderr.toString()}`.replaceAll(/[|\s]+/g, ' ') };
};

describe.skipIf(SHELL === null)('the SimplySign scripts of the release workflow', () => {
  it(
    'stop before any action outside GitHub Actions',
    () => {
      for (const name of ['install.ps1', 'login.ps1', 'logout.ps1']) {
        const ran = runScript(name, {});

        expect([name, ran.exitCode === 0]).toEqual([name, false]);
        expect(ran.output).toContain('this script is for the release workflow only');
      }
    },
    TEST_LIMIT
  );

  it(
    'the login names a missing value, starts nothing, and prints no value that it has',
    () => {
      const github = { GITHUB_ACTIONS: 'true', SIMPLYSIGN_USER: 'user-value-of-the-test' };
      const noSecret = runScript('login.ps1', github);
      const noThumbprint = runScript('login.ps1', { ...github, SIMPLYSIGN_OTPAUTH: 'otpauth-value-of-the-test' });

      expect(noSecret.output).toContain('the environment has no SIMPLYSIGN_OTPAUTH');
      expect(noThumbprint.output).toContain('ASK_MARCEL_SIGN_THUMBPRINT is not a SHA-1 thumbprint');
      expect([noSecret.exitCode === 0, noThumbprint.exitCode === 0]).toEqual([false, false]);
      expect(`${noSecret.output}${noThumbprint.output}`).not.toContain('value-of-the-test');
    },
    TEST_LIMIT
  );
});

describe.skipIf(SHELL === null)('the one-time code of SimplySign', () => {
  it(
    'gives the codes of RFC 6238 for SHA-1, SHA-256 and SHA-512, from the full otpauth text',
    () => {
      const cases = [
        { text: otpauth('SHA1', 20), at: 59, code: '94287082' },
        { text: otpauth('SHA256', 32), at: 59, code: '46119246' },
        { text: otpauth('SHA256', 32), at: 1_111_111_109, code: '68084774' },
        { text: otpauth('SHA-256', 32), at: 20_000_000_000, code: '77737706' },
        { text: otpauth('SHA512', 64), at: 59, code: '90693936' },
        { text: otpauth('SHA256', 32, 6), at: 59, code: '119246' },
      ];
      const ran = run(cases.map(({ text, at }) => `Get-OtpCode (Read-OtpAuth ${quoted(text)}) ${at}`).join('; '));

      expect(ran.output.split(/\r?\n/)).toEqual(cases.map(({ code }) => code));
    },
    TEST_LIMIT
  );

  it(
    'refuses a text that is not a full otpauth text, and prints no part of it',
    () => {
      const cases = [
        { text: SHORT_KEY, says: 'is not a full otpauth text' },
        { text: `otpauth://totp/Test?secret=${SHORT_KEY}`, says: 'has no algorithm' },
        { text: 'otpauth://totp/Test?algorithm=SHA256', says: 'has no secret' },
        { text: 'otpauth://totp/Test?secret=GEZDGNB1890&algorithm=SHA256', says: 'is not Base32' },
        { text: `otpauth://totp/Test?secret=${SHORT_KEY}&algorithm=MD5`, says: 'is not SHA1, SHA256 or SHA512' },
        { text: `otpauth://totp/Test?secret=${SHORT_KEY}&algorithm=SHA256&digits=0`, says: 'are not valid' },
      ];
      const ran = run(cases.map(({ text }) => `try { [void](Read-OtpAuth ${quoted(text)}); 'accepted' } catch { $_.Exception.Message }`).join('; '));

      const lines = ran.output.split(/\r?\n/);
      expect(lines.map((line, index) => line.includes(cases[index]?.says ?? 'no case'))).toEqual(cases.map(() => true));
      expect(ran.output).not.toContain('GEZDGNB');
    },
    TEST_LIMIT
  );

  it(
    'puts each command character of SendKeys between braces',
    () => {
      expect(run(`ConvertTo-SendKeys ${quoted('a+b@example.com')}; ConvertTo-SendKeys ${quoted('+^%~(){}[]')}`).output.split(/\r?\n/)).toEqual([
        'a{+}b@example.com',
        '{+}{^}{%}{~}{(}{)}{{}{}}{[}{]}',
      ]);
    },
    TEST_LIMIT
  );
});
