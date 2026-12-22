import { describe, expect, it } from 'bun:test';
import { readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

// The rehearsal of the signing login, read from its files: it has no secret, it sends no login, and it tries the code
// that the release uses. Only its run on the Windows runner shows that the window opens.
const WORKFLOWS = path.join(import.meta.dir, '..', '..', '..', '.github', 'workflows');
const SCRIPTS = path.join(import.meta.dir, 'simplysign');
const SHELL = Bun.which('pwsh') ?? Bun.which('powershell');
const TEST_LIMIT = 120_000;

type Step = { readonly uses?: string; readonly run?: string; readonly if?: string };
type Job = { readonly 'runs-on': string; readonly environment?: string; readonly permissions?: unknown; readonly steps: ReadonlyArray<Step> };
type Workflow = { readonly on: unknown; readonly permissions: unknown; readonly jobs: Readonly<Record<string, Job>> };

const textOf = (folder: string, name: string): string => readFileSync(path.join(folder, name), 'utf8');
const read = (name: string): Workflow => Bun.YAML.parse(textOf(WORKFLOWS, name)) as Workflow;
const text = textOf(WORKFLOWS, 'signing-rehearsal.yml');
const rehearsal = read('signing-rehearsal.yml');
const jobs = Object.values(rehearsal.jobs);
const runs = jobs.flatMap((job) => job.steps).filter((step) => step.run !== undefined);

// A script without its comment lines.
const codeOf = (name: string): string =>
  textOf(SCRIPTS, name)
    .split('\n')
    .filter((line) => !line.trimStart().startsWith('#'))
    .join('\n');

describe('the rehearsal of the signing login', () => {
  it('has no environment, no secret, no variable and no write access', () => {
    expect(rehearsal.permissions).toEqual({ contents: 'read' });
    expect(jobs.filter((job) => job.environment !== undefined || job.permissions !== undefined)).toEqual([]);
    expect(text).not.toMatch(/secrets\.|vars\.|inherit|pull_request_target/);
  });

  it('starts by hand, and on a pull request that changes the scripts, the pins or the workflow', () => {
    expect(rehearsal.on).toEqual({
      workflow_dispatch: null,
      pull_request: {
        branches: ['main'],
        paths: ['.github/workflows/signing-rehearsal.yml', 'packages/auto-chef/scripts/simplysign/**', 'packages/auto-chef/release-pins.json'],
      },
    });
  });

  it('installs, types and always logs out, on the runner of the job "sign"', () => {
    expect(runs.map((step) => step.run)).toEqual(['./scripts/simplysign/install.ps1', './scripts/simplysign/rehearse-login.ps1', './scripts/simplysign/logout.ps1']);
    expect(runs.at(-1)?.if).toBe('always()');
    expect(jobs.map((job) => job['runs-on'])).toEqual([read('release.yml').jobs['sign']?.['runs-on'] ?? 'no job sign']);
  });

  it('opens the window with the functions of the release, and never presses Enter', () => {
    for (const name of ['login.ps1', 'rehearse-login.ps1']) {
      expect([name, codeOf(name).includes("'window.ps1')"), codeOf(name).includes('Open-LoginWindow')]).toEqual([name, true, true]);
      expect([name, /DllImport|Start-Process|\.SendKeys\(/.test(codeOf(name))]).toEqual([name, false]);
    }
    expect(codeOf('login.ps1')).toContain('{ENTER}');
    expect(codeOf('rehearse-login.ps1')).not.toMatch(/ENTER|~'/);
    expect(codeOf('window.ps1')).not.toContain('ENTER');
  });

  it('copies a field back in the rehearsal only: the login never puts a value on the clipboard', () => {
    expect(codeOf('rehearse-login.ps1')).toContain('Get-Clipboard');
    expect(`${codeOf('login.ps1')}${codeOf('window.ps1')}`).not.toMatch(/clipboard|\^c/i);
  });
});

const runRehearsal = (env: Readonly<Record<string, string>>): { readonly exitCode: number; readonly output: string } => {
  const base = Object.fromEntries(['PATH', 'SystemRoot', 'HOME', 'USERPROFILE'].flatMap((key) => (process.env[key] === undefined ? [] : [[key, process.env[key]]])));
  const command = [SHELL ?? 'pwsh', '-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', path.join(SCRIPTS, 'rehearse-login.ps1')];
  const ran = Bun.spawnSync(command, { cwd: tmpdir(), env: { ...base, NO_COLOR: '1', ...env }, stdout: 'pipe', stderr: 'pipe' });
  return { exitCode: ran.exitCode, output: `${ran.stdout.toString()}${ran.stderr.toString()}`.replaceAll(/[|\s]+/g, ' ') };
};

describe.skipIf(SHELL === null)('the script of the rehearsal', () => {
  it(
    'stops outside GitHub Actions, and stops when the environment has a secret, with no part of its value',
    () => {
      const outside = runRehearsal({});
      const withSecret = runRehearsal({ GITHUB_ACTIONS: 'true', SIMPLYSIGN_OTPAUTH: 'value-of-the-test' });

      expect(outside.output).toContain('this script is for the release workflow only');
      expect(withSecret.output).toContain('the environment has SIMPLYSIGN_OTPAUTH');
      expect(withSecret.output).not.toContain('value-of-the-test');
      expect([outside.exitCode === 0, withSecret.exitCode === 0]).toEqual([false, false]);
    },
    TEST_LIMIT
  );
});
