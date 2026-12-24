import { describe, expect, it } from 'bun:test';
import { readFileSync } from 'node:fs';
import path from 'node:path';

// What an agent does when the computer has no browser for the sign-in. Only the skill text holds it.
const SKILL = path.join(import.meta.dir, '..', '..', '..', 'skills', 'ask-marcel');
const textOf = (...file: ReadonlyArray<string>): string => readFileSync(path.join(SKILL, ...file), 'utf8').replaceAll('\r\n', '\n');
const lineOf = (text: string, start: string): string => text.split('\n').find((line) => line.trimStart().startsWith(start)) ?? '';
const page = textOf('references', 'browser.md');
const sectionOf = (title: string): string => page.split('\n## ').find((section) => section.startsWith(title)) ?? '';
const main = textOf('INSTRUCTIONS.md');

describe('no browser for the sign-in', () => {
  it('has its page at each place where a sign-in can stop', () => {
    expect(lineOf(main, '- Sign-in: run')).toContain('With `browser_missing`: `references/browser.md`.');
    expect(lineOf(main, '3. When `signIn` of `<collect-file>`')).toContain('`needs-browser`: `references/browser.md`.');
    expect(lineOf(textOf('references', 'one-question.md'), '3. `browser_missing`')).toContain('`browser_missing`: `browser.md`.');
    expect(lineOf(textOf('INSTALL.md'), '| Linux | The sign-in')).toContain('No Edge and no Chrome: `references/browser.md`.');
  });

  it('is told one time: a run with nothing new stops only when the plan says it', () => {
    expect(lineOf(main, '3. Stop only when')).toContain('for a browser exactly when `needs-browser`');
  });

  it('never downloads in a scheduled run', () => {
    expect(sectionOf('In a scheduled run (phase 1)')).toContain('Never download, install or sign in.');
  });

  it('uses the collect of a scheduled run that updated the store, and no older one', () => {
    const scheduled = sectionOf('In a scheduled run (phase 1)');

    expect(scheduled).toContain('when this collect updated the store, use it, and never an older one.');
    expect(scheduled).not.toContain('last good collect');
  });

  it('offers the download with its size, only when Edge and Chrome are missing, and waits for the yes', () => {
    const asked = sectionOf('With the owner');

    expect(page).toContain('This computer has no Edge and no Chrome');
    expect(page).toContain('Then offer no download');
    expect(asked).toContain('Install Edge or Chrome.');
    expect(asked).toContain('It is about 300 MB.');
    expect(asked).toContain('With no yes, download nothing.');
    expect(asked).toContain('No restart is necessary');
  });

  it('leaves the command that asks for a password to the owner, and says which shell of Windows a line is for', () => {
    expect(sectionOf('Linux')).toContain('the owner runs this command himself, in his own terminal');
    expect(lineOf(page, '| Windows |')).toContain('for PowerShell. It does not work in `cmd` or Git Bash.');
  });
});
