import { describe, expect, it } from 'bun:test';
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createBunProcesses } from './processes-bun.ts';

// A scheduled run on Windows can start ask-marcel with no console. Each console program that it then starts opens a
// console window of its own, unless its start asks for none.
const SOURCE = path.join(import.meta.dir, '..');
const TEST_LIMIT = 120_000;

const sources = readdirSync(SOURCE, { recursive: true, encoding: 'utf8' })
  .filter((name) => name.endsWith('.ts') && !name.endsWith('.test.ts'))
  .map((name) => ({ name, text: readFileSync(path.join(SOURCE, name), 'utf8') }));

// The text of each call of Bun.spawn or Bun.spawnSync in the code of the program, from its name to the end of its options.
const startsOf = (): ReadonlyArray<string> =>
  sources.flatMap(({ name, text }) => Array.from(text.matchAll(/Bun\.spawn(?:Sync)?\([\s\S]*?\}\);/g), (match) => `${name}: ${match[0]}`));

describe('a program that a run starts opens no console window', () => {
  it('each start of a program asks for no window', () => {
    const starts = startsOf();

    expect(starts.length).toBeGreaterThanOrEqual(3);
    expect(starts.filter((start) => !start.includes('windowsHide: true'))).toEqual([]);
  });

  it('starts programs with Bun.spawn only, the one way that the test above reads', () => {
    const lines = sources.flatMap(({ name, text }) => text.split('\n').map((line) => `${name}: ${line.trim()}`));
    const code = lines.filter((line) => !line.includes(': //')).map((line) => line.replace(/Bun\.spawn(?:Sync)?\(/, ''));

    expect(code.filter((line) => /spawn|child_process|Bun\.\$|from 'bun'/.test(line))).toEqual([]);
  });

  // Prints "none" for a program with no console window, else if that window is visible.
  const ASK = `Add-Type -Namespace Ask -Name Win32 -MemberDefinition '
[DllImport("kernel32.dll")] public static extern IntPtr GetConsoleWindow();
[DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr window);'
$window = [Ask.Win32]::GetConsoleWindow()
if ($window -eq [IntPtr]::Zero) { 'none' } else { "visible: $([Ask.Win32]::IsWindowVisible($window))" }`;

  it.skipIf(process.platform !== 'win32')(
    'on Windows, a program that a background process with no console starts has no visible window',
    async () => {
      const folder = mkdtempSync(path.join(tmpdir(), 'ask-marcel-window-'));
      const [ask, starter, answer] = ['ask.ps1', 'starter.ts', 'answer.txt'].map((name) => path.join(folder, name)) as [string, string, string];
      writeFileSync(ask, ASK);
      writeFileSync(
        starter,
        `import { createBunProcesses } from ${JSON.stringify(path.join(import.meta.dir, 'processes-bun.ts'))};
const run = await createBunProcesses().run(['powershell', '-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', ${JSON.stringify(ask)}], { cwd: process.cwd(), timeoutMs: 60000 });
await Bun.write(${JSON.stringify(answer)}, run.ok ? run.value.output.trim() : run.error.message);`
      );

      const started = createBunProcesses().start([process.execPath, starter], { cwd: process.cwd() });

      expect(started.ok).toBe(true);
      while (!(await Bun.file(answer).exists())) await Bun.sleep(100);
      await Bun.sleep(200);
      expect(['none', 'visible: False']).toContain(readFileSync(answer, 'utf8'));
      rmSync(folder, { recursive: true, force: true, maxRetries: 20, retryDelay: 100 });
    },
    TEST_LIMIT
  );
});
