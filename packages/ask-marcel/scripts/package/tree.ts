import { readdirSync } from 'node:fs';

const textOf = (command: ReadonlyArray<string>, cwd: string): string => {
  const run = Bun.spawnSync([...command], { cwd, stdout: 'pipe', stderr: 'pipe' });
  if (run.exitCode !== 0) throw new Error(`${command.join(' ')} failed in ${cwd}: ${run.stderr.toString()}`);
  return run.stdout.toString().trim();
};

// `all`: no change at all, untracked files included (this repository). `tracked`: no change to a tracked
// file (a tool repository, whose untracked notes do not go into a build).
export const checkTree = (folder: string, label: string, mode: 'all' | 'tracked'): void => {
  const flags = mode === 'all' ? ['--porcelain'] : ['--porcelain', '--untracked-files=no'];
  const changes = textOf(['git', 'status', ...flags], folder);
  if (changes !== '') throw new Error(`${label} has changes that no commit holds; commit them first:\n${changes}`);
};

export const commitOf = (folder: string): string => textOf(['git', 'rev-parse', '--short', 'HEAD'], folder);

// The names that only a workspace has: the data of a run is personal and never goes into a package.
const WORKSPACE_NAMES = [/^\.auto-chef$/, /^memory$/, /^writes\.jsonl$/, /^state\.json$/, /^collect-latest\.json$/, /^(auto-chef|action)-plan-.*\.md$/];

// Every file or folder under `folder` with a workspace name. Playwright (bin/node_modules) is outside code.
export const workspaceFilesIn = (folder: string): ReadonlyArray<string> =>
  readdirSync(folder, { recursive: true, encoding: 'utf8' })
    .filter((entry) => !entry.split(/[\\/]/).includes('node_modules'))
    .filter((entry) => entry.split(/[\\/]/).some((part) => WORKSPACE_NAMES.some((pattern) => pattern.test(part))));
