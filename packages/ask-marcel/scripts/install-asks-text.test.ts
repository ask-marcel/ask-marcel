import { describe, expect, it } from 'bun:test';
import { readFileSync } from 'node:fs';
import path from 'node:path';

// In a trial, an agent started the new program before the yes, and removed the folder of the old name with no question.
const SKILL = path.join(import.meta.dir, '..', '..', '..', 'skills', 'ask-marcel');
const textOf = (...parts: ReadonlyArray<string>): string => readFileSync(path.join(SKILL, ...parts), 'utf8');
const [install, update] = [textOf('INSTALL.md'), textOf('references', 'update.md')];

describe('an install asks first', () => {
  it('starts no program before the yes, and no line invites a try', () => {
    expect(install).toContain('## Both cases\n\nNothing starts the program before the yes.\n');
    expect(install).toContain('| Linux, Mac | `chmod +x <bin>/ask-marcel`. |');
    expect(install).not.toContain('does not start');
  });

  it('gives the folder and the tasks of the old name a question of their own', () => {
    const line = update.split('\n').find((text) => text.startsWith('- **`ask-marcel-auto-chef/`, the old name of this skill,**')) ?? '';

    const words = [
      '<full path>',
      '<names, none, or: I cannot see them>',
      'Wait for the yes: the yes to the install does not count for it.',
      'Change or delete no task by yourself',
    ];

    for (const said of words) expect(line).toContain(said);
  });

  it('replaces a version only after a yes to that question, before the first step', () => {
    const swap = update.split('- **An agent puts a new version in its place**', 2)[1] ?? '';
    const question = swap.indexOf('ask now, with both versions, and wait. A yes to another question does not count.');

    expect(question).toBeGreaterThan(0);
    expect(question).toBeLessThan(swap.indexOf('1. Run `background-job --hold`'));
  });

  it('names both folders of the program of case B, since a later session looks for them there', () => {
    for (const folder of [String.raw`%LOCALAPPDATA%\ask-marcel\<version>`, '~/.local/share/ask-marcel/<version>']) expect(install).toContain(`\`${folder}`);
    expect(textOf('INSTRUCTIONS.md')).toContain('per-user folder');
  });

  it('has the yes on the signature before the script of case B runs', () => {
    expect(install).toContain('After the yes of "Both cases", first as a dry run:');
  });

  it('after a stop, the owner hears where the unpacked folder is, and it goes only when the old version is back', () => {
    expect(install).toContain('After a stop, say where `<new>` (step 4) is, and offer to delete it.');
    expect(update).toContain('Never delete it while the old version is in it.');
  });

  it('sends a server with no screen to the page that names the guide', () => {
    expect(install).toContain('| Linux | The sign-in needs a screen (same page). No Edge and no Chrome: `references/browser.md`.');
    expect(textOf('references', 'browser.md')).toContain('/auth/USAGE.md#a-linux-server-with-no-screen');
  });
});
