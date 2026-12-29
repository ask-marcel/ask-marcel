import { describe, expect, it } from 'bun:test';
import { BUN_LAUNCHER, bunCommand, bunProblem, isOldBun } from './bun-start.ts';

const GOOD = { version: '1.4.5', needed: '1.4.5', isGuarded: true, line: '"/s/bin/ask-marcel"' };

describe('the Bun of the computer', () => {
  it('is too old only when a number is lower, the first ones first', () => {
    for (const version of ['1.4.4', '1.3.99', '0.9.9', '1.4', '1.4.4-canary.9', '', 'x']) expect([version, isOldBun(version, '1.4.5')]).toEqual([version, true]);
    for (const version of ['1.4.5', '1.4.10', '1.10.0', '2.0.0', '1.5.0-canary.12+ab1']) expect([version, isOldBun(version, '1.4.5')]).toEqual([version, false]);
    expect([isOldBun('1.4', '1.4.0'), isOldBun('1.4.5', '1.4')]).toEqual([false, false]);
  });
});

describe('a start of Ask Marcel with Bun', () => {
  it('gives Bun the settings files of Ask Marcel, each in one word with its path', () => {
    expect(bunCommand('/b/bun', (name) => `/a b/bin/${name}`)).toEqual([
      '/b/bun',
      '--config=/a b/bin/bunfig.toml',
      '--tsconfig-override=/a b/bin/tsconfig.json',
      '/a b/bin/ask-marcel.js',
    ]);
    expect(BUN_LAUNCHER).toBe('ask-marcel');
  });

  it('goes on with a good Bun and our settings', () => {
    expect(bunProblem(GOOD)).toBeUndefined();
  });

  it('says in one sentence what is wrong and what to do: no Bun first, then the version, then the settings', () => {
    expect(bunProblem({ ...GOOD, version: undefined, isGuarded: false })).toBe(
      'Ask Marcel did not start: these files need Bun 1.4.5 or newer (https://bun.sh), and another program ran them.'
    );
    expect(bunProblem({ ...GOOD, version: '1.2.0', isGuarded: false })).toBe(
      'Ask Marcel did not start: it needs Bun 1.4.5 or newer, and this computer has Bun 1.2.0. Update Bun, for example with "bun upgrade", then try again.'
    );
    expect(bunProblem({ ...GOOD, isGuarded: false })).toBe(
      'Ask Marcel did not start: Bun must get the two settings files of Ask Marcel, so that it reads none from the folder where you start it. Always start it with this whole line, then the command: "/s/bin/ask-marcel"'
    );
  });
});
