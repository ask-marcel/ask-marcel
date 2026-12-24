import { describe, expect, it } from 'bun:test';
import { shellLine, shownLine } from './shell-line.ts';

const lineOf = (folder: string, shell: 'sh' | 'powershell'): string => shellLine(['ask-marcel', '--workspace', folder, '--since', '2026-11-26'], shell);

describe('a command that the owner can paste', () => {
  it.each([
    ['/home/me/work', '/home/me/work'],
    ['/my work', "'/my work'"],
    ['/my $HOME', "'/my $HOME'"],
    ['/a`date`b', "'/a`date`b'"],
    ["/Ann's $work", String.raw`'/Ann'\''s $work'`],
    [String.raw`/a\b`, String.raw`'/a\b'`],
    ['', "''"],
  ])('on Linux and on Mac keeps the folder %s as it is', (folder, word) => {
    expect(lineOf(folder, 'sh')).toBe(`ask-marcel --workspace ${word} --since 2026-11-26`);
  });

  it.each([
    [String.raw`C:\work`, String.raw`C:\work`],
    [String.raw`C:\my work`, String.raw`'C:\my work'`],
    [String.raw`C:\my $env`, String.raw`'C:\my $env'`],
    ['C:\\a`nb', "'C:\\a`nb'"],
    [String.raw`C:\Ann's work`, String.raw`'C:\Ann''s work'`],
    ['C:\\Ann\u{2019}s', "'C:\\Ann\u{2019}\u{2019}s'"],
  ])('in PowerShell keeps the folder %s as it is', (folder, word) => {
    expect(lineOf(folder, 'powershell')).toBe(`ask-marcel --workspace ${word} --since 2026-11-26`);
  });

  it('in PowerShell starts a program between quotes with &, and only there', () => {
    const words = [String.raw`C:\New Skills\ask-marcel.exe`, 'store-setup'];

    expect(shellLine(words, 'powershell')).toBe(String.raw`& 'C:\New Skills\ask-marcel.exe' store-setup`);
    expect(shellLine(['/new skills/ask-marcel', 'store-setup'], 'sh')).toBe("'/new skills/ask-marcel' store-setup");
  });

  it('is shown as code with a mark that no backtick in it ends, and with the place to paste it', () => {
    expect(shownLine('ask-marcel check', 'sh')).toBe('`ask-marcel check` in a terminal');
    expect(shownLine('a `b` ``c`` d', 'powershell')).toBe('```a `b` ``c`` d``` in PowerShell');
  });
});
