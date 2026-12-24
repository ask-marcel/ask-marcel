import { describe, expect, it } from 'bun:test';
import { toolCallOf } from './tool-call.ts';

const TOOL = 'ask-marcel-office-auth';

describe('the call of a tool that a person copies into a terminal', () => {
  it.each(['linux', 'darwin'] as const)('has the quoted path of the program on %s', (platform) => {
    expect(toolCallOf({ program: '/home/new user/ask-marcel', tool: TOOL, platform })).toBe('"/home/new user/ask-marcel" tool ask-marcel-office-auth');
  });

  it('is for PowerShell on Windows', () => {
    const program = String.raw`C:\Users\New User\ask-marcel.exe`;

    expect(toolCallOf({ program, tool: TOOL, platform: 'win32' })).toBe(String.raw`& "C:\Users\New User\ask-marcel.exe" tool ask-marcel-office-auth`);
  });

  it.each([
    [String.raw`C:\a$b\x.exe`, String.raw`& 'C:\a$b\x.exe' tool ask-marcel-office-auth`],
    [String.raw`C:\it's\x.exe`, String.raw`& "C:\it's\x.exe" tool ask-marcel-office-auth`],
    [String.raw`C:\it's $b\x.exe`, String.raw`& 'C:\it''s $b\x.exe' tool ask-marcel-office-auth`],
    ['C:\\a`b\\x.exe', "& 'C:\\a`b\\x.exe' tool ask-marcel-office-auth"],
    ['C:\\\u{201C}a\u{2019}\\x.exe', "& 'C:\\\u{201C}a\u{2019}\u{2019}\\x.exe' tool ask-marcel-office-auth"],
  ])('keeps each sign of the Windows path %s', (program, call) => {
    expect(toolCallOf({ program, tool: TOOL, platform: 'win32' })).toBe(call);
  });

  // The shell itself reads the line: `printf` gets the words that it made of it.
  it.each(["/a b/it's", '/a$HOME/x', '/a"b/x', '/a`id`/x', String.raw`/a\b/x`, String.raw`/it's "$a" \b/x`, '/a!b/x', '/plain/x'])(
    'gives the shell the path %s as one word',
    async (program) => {
      const shell = Bun.spawn(['sh', '-c', String.raw`printf '%s\n' ` + toolCallOf({ program, tool: TOOL, platform: 'linux' })], { stdout: 'pipe' });

      expect(await new Response(shell.stdout).text()).toBe(`${program}\ntool\n${TOOL}\n`);
    }
  );

  it('uses single quotes for a `!`, which an interactive bash reads', () => {
    expect(toolCallOf({ program: '/a!b/x', tool: TOOL, platform: 'linux' })).toBe("'/a!b/x' tool ask-marcel-office-auth");
  });
});
