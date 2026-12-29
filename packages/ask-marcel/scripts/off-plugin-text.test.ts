import { describe, expect, it } from 'bun:test';
import { readFileSync } from 'node:fs';
import path from 'node:path';

// What the owner reads and says about a plugin that is off. It closed a fault of the first trial of test-2.
const SKILL = path.join(import.meta.dir, '..', '..', '..', 'skills', 'ask-marcel');
const textOf = (...file: ReadonlyArray<string>): string => readFileSync(path.join(SKILL, ...file), 'utf8').replaceAll('\r\n', '\n');

describe('the text on a plugin that is off', () => {
  it('has a row on the start page, and says that no run starts', () => {
    expect(textOf('SKILL.md')).toContain('| **To switch on a plugin.** | Read `references/plugins.md`, section 1. |');
    expect(textOf('references', 'plugins.md')).toContain('"Switch on the plugin <name>", with no run: only this.');
  });

  it('the update guide says that the plugins stay on, and what the owner says for one that is off', () => {
    const after =
      textOf('references', 'update.md')
        .split('\n')
        .find((line) => line.startsWith('- **After the update**')) ?? '';

    expect(after).toContain('each plugin stays on, also one that starts Ask Marcel');
    expect(after).toContain('"Ask Marcel, switch on the plugin <name>"');
  });

  it('both guides name the one change that turns off a plugin that starts Ask Marcel', () => {
    expect(textOf('references', 'plugins.md')).toContain('Only a change between the normal and the Bun zip does: show it and ask again.');
    expect(textOf('references', 'update.md')).toContain('Only a change between the normal zip and the Bun zip turns that one off: show it and ask again');
  });
});
