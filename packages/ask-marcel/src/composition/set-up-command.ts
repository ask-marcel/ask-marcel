import path from 'node:path';
import type { CommandStart, Shell } from '../domain/shell-line.ts';
import type { Tools } from '../use-cases/ports/tools.ts';

type Places = { readonly workspace: string; readonly store: string };

// The shell of a computer: the skill for Windows starts its commands in PowerShell.
export const shellOf = (platform: string): Shell => (platform === 'win32' ? 'powershell' : 'sh');

const SYNC_TOOL = 'ask-marcel-office-sync';
// The first version that names each place that Microsoft refused in a list.
const NAMES_REFUSED = '>=0.4.0';

// The words that start a set-up of this workspace from any folder, for the question of `old-lists.ts`. `self`: the program with
// its full path. Null: the sync tool in use is an older one, or its version is not known. To read the lists again with it can lose a
// place without a word once more, so nobody is asked.
export const setUpCommandOf = async (tools: Tools, self: ReadonlyArray<string>, { workspace, store }: Places): Promise<CommandStart | null> => {
  const found = await tools.find(SYNC_TOOL);
  const version = found.ok ? found.value?.version : undefined;
  // "0.4.0 (abc1234)": the commit is no part of the version.
  if (version === undefined || !Bun.semver.satisfies(version.split(' ', 1).join(''), NAMES_REFUSED)) return null;
  const [folder, copy] = [path.resolve(workspace), path.resolve(store)];
  const isOwn = copy === path.join(folder, '.marcel', 'store');
  return { words: [...self, 'store-setup', '--workspace', folder, ...(isOwn ? [] : ['--store', copy])], shell: shellOf(process.platform) };
};
