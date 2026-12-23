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
const rehearsal = read('signing-rehearsal.yml');
const jobs = Object.values(rehearsal.jobs);
const runs = (rehearsal.jobs['login-window']?.steps ?? []).filter((step) => step.run !== undefined);

// A script without its comment lines.
const codeOf = (name: string): string =>
  textOf(SCRIPTS, name)
    .split('\n')
    .filter((line) => !line.trimStart().startsWith('#'))
    .join('\n');

// The keys of each Send-Keys call.
const keysOf = (name: string): ReadonlyArray<string> => Array.from(codeOf(name).matchAll(/Send-Keys \$(?:login\.Id|ProcessId) (.+)$/gm), ([, keys = '']) => keys);

describe('the rehearsal of the signing login', () => {
  it('has no environment, no secret, no variable and no write access', () => {
    expect(rehearsal.permissions).toEqual({ contents: 'read' });
    expect(jobs.filter((job) => job.environment !== undefined || job.permissions !== undefined)).toEqual([]);
    // The parsed file has no comments: no expression, and no other key, can name the secrets or the variables.
    expect(JSON.stringify(rehearsal)).not.toMatch(/secrets|vars|inherit|pull_request_target/i);
  });

  it('starts by hand, and on a pull request that changes the scripts, the pins or the workflow', () => {
    expect(rehearsal.on).toEqual({
      workflow_dispatch: null,
      pull_request: {
        branches: ['main'],
        paths: ['.github/workflows/signing-rehearsal.yml', 'packages/ask-marcel/scripts/simplysign/**', 'packages/ask-marcel/release-pins.json'],
      },
    });
  });

  it('installs, types and always logs out, on the runner of the job "sign"', () => {
    expect(runs.map((step) => step.run)).toEqual(['./scripts/simplysign/install.ps1', './scripts/simplysign/rehearse-login.ps1', './scripts/simplysign/logout.ps1']);
    expect(runs.at(-1)?.if).toBe('always()');
    expect([rehearsal.jobs['login-window']?.['runs-on']]).toEqual([read('release.yml').jobs['sign']?.['runs-on'] ?? 'no job sign']);
  });

  it('has one more job only, which skips the login window for the pins of other programs, and never when it fails', () => {
    const changed = rehearsal.jobs['changed'] as unknown as { readonly outputs: unknown; readonly steps: ReadonlyArray<Record<string, unknown>> };

    expect(Object.keys(rehearsal.jobs)).toEqual(['changed', 'login-window']);
    expect(rehearsal.jobs['login-window']).toMatchObject({ needs: 'changed', if: "${{ !cancelled() && needs.changed.outputs.rehearse != 'false' }}" });
    expect(changed.outputs).toEqual({ rehearse: '${{ steps.needed.outputs.rehearse }}' });
    expect(changed.steps).toEqual([
      { uses: expect.stringMatching(/^actions\/checkout@[0-9a-f]{40}$/), with: { 'persist-credentials': false, 'fetch-depth': 2 } },
      { id: 'needed', env: { BASE: "${{ github.event_name == 'pull_request' && 'HEAD^1' || '' }}" }, run: 'bash scripts/rehearsal-needed.sh "$BASE" >> "$GITHUB_OUTPUT"' },
    ]);
    expect(changed).not.toHaveProperty('continue-on-error');
  });

  it('opens the window with the functions of the release, and never presses Enter', () => {
    for (const name of ['login.ps1', 'rehearse-login.ps1']) {
      expect([name, codeOf(name).includes("'window.ps1')"), codeOf(name).includes('Open-LoginWindow')]).toEqual([name, true, true]);
      expect([name, /DllImport|Start-Process|\.SendKeys\(/.test(codeOf(name))]).toEqual([name, false]);
    }
    expect(keysOf('login.ps1')).toContain("'{ENTER}'");
    // SendKeys reads {ENTER} in any case, and also ~, as the Enter key.
    expect(`${codeOf('rehearse-login.ps1')}${codeOf('window.ps1')}`).not.toMatch(/enter|~/i);
  });

  it('presses Enter one time in the login, after the code: a second one could send a login again and lock the account', () => {
    expect(keysOf('login.ps1')).toEqual([
      "'^a'",
      '(ConvertTo-SendKeys $user)',
      "'{TAB}'",
      "'^a'",
      '(Get-OtpCode $otp ([DateTimeOffset]::UtcNow.ToUnixTimeSeconds()))',
      "'{ENTER}'",
    ]);
    expect(codeOf('login.ps1').match(/enter|~/gi)).toEqual(['ENTER']);
    expect(codeOf('login.ps1').match(/Send-Keys/g)).toHaveLength(6);
    expect(codeOf('login.ps1').match(/Open-LoginWindow/g)).toHaveLength(1);
  });

  it('types only while the login window is in front, and exactly the keys that it gets', () => {
    expect(codeOf('window.ps1')).toContain(
      "  if (-not (Test-InFront $ProcessId)) { throw 'simplysign: the login window is not in front, so nothing more is typed.' }\n  $shell.SendKeys($Keys)\n"
    );
    expect(codeOf('window.ps1').match(/SendKeys/g)).toHaveLength(1);
  });

  it('types into the two fields, proves that TAB left the first one, and clears both', () => {
    const [first = '', second = '', end = ''] = codeOf('rehearse-login.ps1')
      .split('try { $login = Open-LoginWindow } catch { Show-Screen; throw }\n')
      .at(-1)
      ?.split(/^if \(\$copied -ne \$invented\) \{ throw .*$/m) as ReadonlyArray<string>;
    const typed = [first, second, end].map((part) =>
      Array.from(part.matchAll(/^(?:Send-Keys \$login\.Id (.+)|\$copied = (Copy-Field) \$login\.Id)$/gm), ([, keys, copy]) => keys ?? copy)
    );

    expect(typed).toEqual([
      ["'^a'", '(ConvertTo-SendKeys $invented)', 'Copy-Field'],
      ["'{TAB}'", "'^a'", "'000000'", "'+{TAB}'", 'Copy-Field'],
      ["'{DEL}'", "'{TAB}'", "'^a'", "'{DEL}'"],
    ]);
    expect(keysOf('rehearse-login.ps1')).toHaveLength(12);
    expect(codeOf('rehearse-login.ps1')).toContain(
      "  Set-Clipboard -Value 'nothing copied'\n  Send-Keys $ProcessId '^a'\n  Send-Keys $ProcessId '^c'\n  return ([string](Get-Clipboard -Raw)).Trim()\n"
    );
  });

  it('prints which processes have a window when no login window comes, and no script prints a title', () => {
    expect(codeOf('rehearse-login.ps1')).toContain('try { $login = Open-LoginWindow } catch { Show-Screen; throw }\n');
    expect(['login.ps1', 'window.ps1', 'rehearse-login.ps1'].filter((name) => /title/i.test(codeOf(name)))).toEqual([]);
  });

  it('copies a field back in the rehearsal only: the login never puts a value on the clipboard', () => {
    expect(codeOf('rehearse-login.ps1')).toContain('Get-Clipboard');
    expect(`${codeOf('login.ps1')}${codeOf('window.ps1')}`).not.toMatch(/clipboard|\^c/i);
  });
});

const runRehearsal = (env: Readonly<Record<string, string>>): { readonly exitCode: number | null; readonly output: string } => {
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

  it.each([
    ['the first try', 2, 'open 2'],
    ['a start that was lost', 3, 'open 3'],
    ['the last start', 7, 'open 7'],
    ['no start', 99, 'closed 7: simplysign: no login window after 7 starts'],
  ])(
    'waits for the window, and starts the program again while there is none: the window comes with %s',
    (_name, opensAt, expected) => {
      // The function of window.ps1 alone, with a program, a clock and a window of the test.
      const from = textOf(SCRIPTS, 'window.ps1').split('function Open-LoginWindow', 2)[1] ?? '';
      const script = [
        "$ErrorActionPreference = 'Stop'; $global:starts = 0; $program = 'none'",
        'function Start-Process { $global:starts++ }',
        'function Start-Sleep {}',
        `function Get-LoginProcess { if ($global:starts -ge ${opensAt}) { return 'a window' } }`,
        `function Open-LoginWindow${from}`,
        'try { [void](Open-LoginWindow); "open $global:starts" } catch { "closed ${global:starts}: $_" }',
      ].join('\n');
      const ran = Bun.spawnSync([SHELL ?? 'pwsh', '-NoProfile', '-NonInteractive', '-Command', script], { cwd: tmpdir(), stdout: 'pipe', stderr: 'pipe' });

      expect(ran.stdout.toString()).toContain(expected);
    },
    TEST_LIMIT
  );
});
