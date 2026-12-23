import { describe, expect, it } from 'bun:test';
import { existsSync } from 'node:fs';
import path from 'node:path';

// The guard of src/test-helpers/no-token-preload.ts, as a program that a test starts sees it.
const SHOW = `
  const variables = Object.keys(process.env).filter((name) => name.startsWith('ASKMARCEL_TOKEN_'));
  console.log(JSON.stringify({ home: require('node:os').homedir(), helper: process.env.ASKMARCEL_TOKEN_COMMAND, variables }));
`;

describe('a program that a test starts never comes to a real sign-in', () => {
  it('its home folder holds no sign-in, its token helper does not exist, and no variable holds a token', () => {
    const { stdout } = Bun.spawnSync([process.execPath, '-e', SHOW], { env: process.env, stdin: 'ignore', stderr: 'ignore' });
    const { home, helper, variables } = JSON.parse(stdout.toString()) as { readonly home: string; readonly helper?: string; readonly variables: ReadonlyArray<string> };

    expect(path.basename(home)).toMatch(/^ask-marcel-no-home-\d+$/);
    expect(helper).toBe(path.join(home, 'no-token-helper'));
    expect(variables).toEqual(['ASKMARCEL_TOKEN_COMMAND']);
    expect([helper ?? home, path.join(home, '.ask-marcel')].map((file) => existsSync(file))).toEqual([false, false]);
  });
});
