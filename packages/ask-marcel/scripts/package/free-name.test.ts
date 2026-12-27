import { expect, it } from 'bun:test';
import path from 'node:path';
import { inScratchRepo, SCRATCH_REPO_MS } from '../scratch-repo.ts';
import type { ScratchRepo } from '../scratch-repo.ts';
import { checkFreeName } from './free-name.ts';

// A repository and its public place. The clone does not know the tags that somebody made there.
const published = (repo: ScratchRepo, tag: ReadonlyArray<string>): void => {
  const place = path.join(repo.dir, 'public.git');
  repo.git(['init', '-q', '--bare', place]);
  repo.git(['remote', 'add', 'origin', place]);
  repo.commit('feat: first');
  repo.git(['tag', ...tag]);
  repo.git(['push', '-q', 'origin', 'main', '--tags']);
  repo.git(['tag', '-d', tag.at(-1) ?? '']);
};

it(
  'a build stops when its name is public already on another commit, also with a tag that has a text',
  () => {
    for (const tag of [['test-2'], ['-a', '-m', 'the second test', 'test-2']])
      inScratchRepo((repo) => {
        published(repo, tag);
        // The same commit can be built again.
        expect(() => checkFreeName(repo.dir, 'test-2')).not.toThrow();
        repo.commit('fix: later');
        expect(() => checkFreeName(repo.dir, 'test-2')).toThrow('test-2 is public already, on another commit. Put "test-2" into latest.json');
        expect(() => checkFreeName(repo.dir, 'test-3')).not.toThrow();
      });
  },
  SCRATCH_REPO_MS
);

it(
  'a normal version has a tag with a "v"',
  () =>
    inScratchRepo((repo) => {
      published(repo, ['v0.1.0']);
      repo.commit('fix: later');
      expect(() => checkFreeName(repo.dir, '0.1.0')).toThrow('v0.1.0 is public already');
    }),
  SCRATCH_REPO_MS
);

it(
  'a build stops when nobody can look, and with no good name',
  () =>
    inScratchRepo((repo) => {
      expect(() => checkFreeName(repo.dir, 'test-2')).toThrow('ls-remote');
      expect(() => checkFreeName(repo.dir, 'next')).toThrow('package.json has no good release name: "next"');
    }),
  SCRATCH_REPO_MS
);
