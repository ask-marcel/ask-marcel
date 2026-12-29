import { expect, it } from 'bun:test';
import { programCallOf, toolCallOf } from './tool-call.ts';

const TOOL = 'ask-marcel-office-auth';

it('the words after the program are quoted as the program is, for PowerShell and for a shell', () => {
  const words = ['--config=/a b/$x/bunfig.toml', '/a b/ask-marcel.js'];

  expect(toolCallOf({ program: 'C:/b/bun.exe', words, tool: TOOL, platform: 'win32' })).toBe(
    '& "C:/b/bun.exe" \'--config=/a b/$x/bunfig.toml\' "/a b/ask-marcel.js" tool ask-marcel-office-auth'
  );
  expect(programCallOf({ program: '/b/bun', words, platform: 'linux' })).toBe('"/b/bun" \'--config=/a b/$x/bunfig.toml\' "/a b/ask-marcel.js"');
});
