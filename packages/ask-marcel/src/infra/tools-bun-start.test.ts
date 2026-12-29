import { expect, it } from 'bun:test';
import { commandOf, createBunTools } from './tools-bun.ts';

const TOOL = 'ask-marcel-office-sync';
const places = { ownProgram: '/s/bin/ask-marcel.js', inside: [TOOL], start: ['/b/bun', '--config=/s/bin/bunfig.toml', '/s/bin/ask-marcel.js'] };

it('in the package for Bun, a tool starts with the words of Bun, and its path is our file, not the one of Bun', async () => {
  const command = [...places.start, 'tool', TOOL];

  expect(commandOf(places, TOOL)).toEqual(command);
  expect(await createBunTools({ ...places, versions: { [TOOL]: '0.6.0 (73f52ad)' } }).find(TOOL)).toEqual({
    ok: true,
    value: { tool: TOOL, path: '/s/bin/ask-marcel.js', place: 'package', version: '0.6.0 (73f52ad)', command },
  });
  expect(commandOf(places, 'no-such-tool')).toEqual(['no-such-tool']);
});
