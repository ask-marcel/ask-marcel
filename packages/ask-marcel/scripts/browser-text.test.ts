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

  it('on a computer with no screen, a person signs in where he sees the window, and only collect runs under xvfb-run', () => {
    const noScreen = sectionOf('Linux: no screen');

    expect(page.split('\n##', 1)[0]).toContain('For a computer with no screen, read only the section "Linux: no screen".');
    expect(noScreen).toContain('auth/USAGE.md#a-linux-server-with-no-screen');
    expect(noScreen).toContain('In its step 4, use `login --renew`. Never start this sign-in with `xvfb-run`: nobody can see that window.');
    expect(lineOf(noScreen, '- **`collect`**')).toContain('put `xvfb-run -a` before the whole command');
    expect(lineOf(noScreen, '- **The background update**')).toContain('cannot renew the sign-in on such a computer');
    expect(lineOf(textOf('references', 'background.md'), '**"Ask Marcel, sign in":**')).toContain('on a computer with no screen: `browser.md`');
  });

  it('is the page for a computer with no screen at each place that starts a sign-in or a collect', () => {
    expect(lineOf(main, '- Sign-in: run')).toContain('Linux with no screen: the same page, before `login` and `collect`.');
    expect(lineOf(textOf('references', 'one-question.md'), '3. `browser_missing`')).toContain('Linux, no screen: the same page first.');
    expect(lineOf(textOf('INSTALL.md'), '| Linux | The sign-in')).toContain('No screen: section "Linux: no screen".');
    expect(sectionOf('Linux: no screen')).toContain('Then no new window opens for 15 minutes, and up to 1 hour after more failures, also under `xvfb-run -a`.');
  });
});
