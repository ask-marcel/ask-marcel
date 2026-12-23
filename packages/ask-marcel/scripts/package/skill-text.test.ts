import { afterEach, describe, expect, it } from 'bun:test';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { pluginFilesIn } from './skill-text.ts';

const made: string[] = [];

// A stage folder with these files, each with a short text.
const stageWith = (files: ReadonlyArray<string>): string => {
  const folder = mkdtempSync(path.join(tmpdir(), 'skill-text-'));
  made.push(folder);
  for (const file of files) {
    mkdirSync(path.dirname(path.join(folder, file)), { recursive: true });
    writeFileSync(path.join(folder, file), 'text\n');
  }
  return folder;
};

const found = (folder: string): ReadonlyArray<string> =>
  pluginFilesIn(folder)
    .map((entry) => entry.replaceAll('\\', '/'))
    .toSorted((a, b) => a.localeCompare(b));

afterEach(() => {
  for (const folder of made.splice(0)) rmSync(folder, { recursive: true, force: true });
});

describe('the plugin files of the package', () => {
  it('allows the format reference and the samples of the skill text, and nothing else with plugin in its name', () => {
    const stage = stageWith([
      'SKILL.md',
      'references/plugins.md',
      'references/plugin-samples.md',
      'references/receipt.md',
      'references/plugin-other.md',
      'plugins/x.md',
      'node_modules/plugin-kit/index.md',
    ]);

    expect(found(stage)).toEqual(['plugins', 'plugins/x.md', 'references/plugin-other.md']);
  });

  it('refuses a samples file in another folder', () => {
    expect(found(stageWith(['plugin-samples.md', 'agents/plugin-samples.md']))).toEqual(['agents/plugin-samples.md', 'plugin-samples.md']);
  });
});
