import { tagOf } from '../../src/domain/release-file.ts';
import { releaseOf } from '../../src/domain/release-name.ts';

// A hook hands GIT_DIR to its command. This look is about `folder` and nothing else.
const environment = (): Record<string, string | undefined> => ({
  ...Object.fromEntries(Object.entries(process.env).filter(([key]) => !key.startsWith('GIT_'))),
  GIT_TERMINAL_PROMPT: '0',
});

const said = (folder: string, command: ReadonlyArray<string>): string => {
  const run = Bun.spawnSync(['git', ...command], { cwd: folder, env: environment(), stdout: 'pipe', stderr: 'pipe' });
  if (run.exitCode !== 0) throw new Error(`git ${command.join(' ')} failed in ${folder}: ${run.stderr.toString()}`);
  return run.stdout.toString().trim();
};

// Two builds with one name: the users of the first one never hear about the second. It happens when nobody made the pull request
// that belongs to a public release (latest.json, and `release` in package.json). GitHub is asked, because a clone can miss the tag.
export const checkFreeName = (folder: string, release: string): void => {
  const name = releaseOf(release);
  if (name === undefined) throw new Error(`package.json has no good release name: "${release}"`);
  const tag = tagOf(name);
  // A tag with a text of its own has a second line, with ^{}, for its commit.
  const lines = said(folder, ['ls-remote', 'origin', `refs/tags/${tag}`, `refs/tags/${tag}^{}`]).split('\n');
  const commit = lines.at(-1)?.split('\t', 1)[0] ?? '';
  if (commit === '' || commit === said(folder, ['rev-parse', 'HEAD'])) return;
  throw new Error(
    `${tag} is public already, on another commit. Put "${release}" into latest.json and the name of the next build into package.json ("release"). For a local test only: --dirty.`
  );
};
