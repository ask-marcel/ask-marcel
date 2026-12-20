import { describe, expect, it } from 'bun:test';
import { testedOf } from './tested.ts';

describe('the field "tested" of VERSION.json', () => {
  it('a zip of a release run names the test that must pass before the release is public, and the run', () => {
    const run = 'https://github.com/ask-marcel/ask-marcel/actions/runs/123';

    expect(testedOf('macOS arm64', run)).toEqual({ tested: 'published only after the smoke test on macOS arm64 in this release run', run });
  });

  it('a zip of another build says that the build tested nothing, and names no run', () => {
    expect(testedOf('Linux x64', undefined)).toEqual({ tested: 'not by the build' });
  });

  it('an address that is not a run of GitHub Actions is refused', () => {
    for (const run of [
      '',
      'https://example.com/actions/runs/1',
      'https://github.com/ask-marcel/ask-marcel/actions/runs/',
      'https://github.com/ask-marcel/ask-marcel/actions/runs/1?x',
    ])
      expect(() => testedOf('Linux x64', run)).toThrow('--release-run needs the address of a GitHub Actions run');
  });
});
