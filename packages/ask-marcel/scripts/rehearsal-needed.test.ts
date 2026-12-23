import { afterAll, describe, expect, it } from 'bun:test';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

// Which pull requests need the rehearsal of the signing login: a change of the SimplySign pin does, a change of another
// pin in the same file does not. Each case has a repository of its own.
const SCRIPT = path.join(import.meta.dir, 'rehearsal-needed.sh');
const PINS = 'packages/ask-marcel/release-pins.json';
const TEST_LIMIT = 60_000;

const env = Object.fromEntries(Object.entries(process.env).filter(([name]) => !name.startsWith('GIT_')));

const git = (cwd: string, ...args: ReadonlyArray<string>): void => {
  const ran = Bun.spawnSync(['git', '-c', 'user.name=t', '-c', 'user.email=t@e.st', '-c', 'commit.gpgsign=false', ...args], { cwd, env, stderr: 'pipe' });
  if (ran.exitCode !== 0) throw new Error(ran.stderr.toString());
};

const pinsWith = (bun: string, version: string): string => JSON.stringify({ bun, simplySign: { version, sha256: 'a' } });
const put = (folder: string, name: string, text: string): void => {
  mkdirSync(path.dirname(path.join(folder, name)), { recursive: true });
  writeFileSync(path.join(folder, name), text);
};

describe('the need for a rehearsal of the signing login', () => {
  const root = mkdtempSync(path.join(tmpdir(), 'rehearsal-needed-'));
  afterAll(() => rmSync(root, { recursive: true, force: true }));

  // A pull request that writes these files, and what the script says about it.
  const answerFor = (files: Readonly<Record<string, string>>, base = 'HEAD^1'): { readonly exitCode: number | null; readonly stdout: string } => {
    const folder = mkdtempSync(path.join(root, 'repository-'));
    git(folder, 'init', '-q', '-b', 'main');
    put(folder, PINS, pinsWith('1.0.0', '9.0.0'));
    git(folder, 'add', '-A');
    git(folder, 'commit', '-q', '-m', 'base');
    for (const [name, text] of Object.entries(files)) put(folder, name, text);
    git(folder, 'add', '-A');
    git(folder, 'commit', '-q', '--allow-empty', '-m', 'change');
    const ran = Bun.spawnSync(['bash', SCRIPT, base], { cwd: folder, env, stdout: 'pipe', stderr: 'pipe' });
    return { exitCode: ran.exitCode, stdout: ran.stdout.toString() };
  };

  it.each([
    ['the SimplySign pin changed', { [PINS]: pinsWith('1.0.0', '9.0.1') }, 'true'],
    ['another pin changed', { [PINS]: pinsWith('1.0.1', '9.0.0') }, 'false'],
    ['only the form of the pins changed', { [PINS]: '{ "simplySign": { "sha256": "a", "version": "9.0.0" },\n "bun": "1.0.0" }\n' }, 'false'],
    ['a signing script changed', { 'packages/ask-marcel/scripts/simplysign/login.ps1': 'x' }, 'true'],
    ['the workflow changed', { '.github/workflows/signing-rehearsal.yml': 'x' }, 'true'],
    ['a script and another pin changed', { 'packages/ask-marcel/scripts/simplysign/window.ps1': 'x', [PINS]: pinsWith('1.0.1', '9.0.0') }, 'true'],
  ])(
    'when %s',
    (_name, files, expected) => {
      expect(answerFor(files)).toEqual({ exitCode: 0, stdout: `rehearse=${expected}\n` });
    },
    TEST_LIMIT
  );

  it(
    'is always there for a start by hand, and a base that does not exist or pins that are no JSON fail',
    () => {
      expect(answerFor({}, '')).toEqual({ exitCode: 0, stdout: 'rehearse=true\n' });
      for (const ran of [answerFor({}, 'no-such-commit'), answerFor({ [PINS]: 'no JSON' })]) {
        expect([ran.exitCode === 0, ran.stdout]).toEqual([false, '']);
      }
    },
    TEST_LIMIT
  );

  it(
    'is there when the base has the pins at a different path: nothing shows that the SimplySign pin is the same',
    () => {
      const folder = mkdtempSync(path.join(root, 'repository-'));
      git(folder, 'init', '-q', '-b', 'main');
      put(folder, 'packages/old-name/release-pins.json', pinsWith('1.0.0', '9.0.0'));
      git(folder, 'add', '-A');
      git(folder, 'commit', '-q', '-m', 'base');
      git(folder, 'mv', 'packages/old-name', 'packages/ask-marcel');
      git(folder, 'commit', '-q', '-m', 'move');

      const ran = Bun.spawnSync(['bash', SCRIPT, 'HEAD^1'], { cwd: folder, env, stdout: 'pipe', stderr: 'pipe' });

      expect([ran.exitCode, ran.stdout.toString()]).toEqual([0, 'rehearse=true\n']);
    },
    TEST_LIMIT
  );
});
