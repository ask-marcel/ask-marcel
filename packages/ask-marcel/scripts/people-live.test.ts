import { describe, expect, it } from 'bun:test';
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';

// The people directory costs one call for each person of the company, so the skill never copies it. It looks a person up live.
const SKILL = path.join(import.meta.dir, '..', '..', '..', 'skills', 'ask-marcel');
const textOf = (...file: ReadonlyArray<string>): string => readFileSync(path.join(SKILL, ...file), 'utf8').replaceAll('\r\n', '\n');
const files = ['.', 'agents', 'references'].flatMap((folder) =>
  readdirSync(path.join(SKILL, folder))
    .filter((name) => name.endsWith('.md'))
    .map((name) => path.join(folder, name))
);
const people = textOf('references', 'question-routes.md').split('\n## 5. People\n', 2)[1]?.split('\n## ', 1)[0] ?? '';

describe('the people of the company', () => {
  it('no command of the skill copies the people directory', () => {
    const commands = files.flatMap((file) => textOf(file).match(/`[^`\n]*(?:store-setup|ask-marcel-office-sync) [^`\n]*`/gu) ?? []);

    expect(commands.filter((command) => command.includes('--todo-lists all'))).toHaveLength(1);
    expect(commands.filter((command) => command.includes('--people'))).toEqual([]);
    expect(readFileSync(path.join(SKILL, '..', '..', 'packages', 'ask-marcel', 'README.md'), 'utf8')).not.toContain('all --people');
    expect(textOf('references', 'store-setup.md')).toContain('Never add or offer `--people`');
  });

  it('are looked up live, one at a time, and are no gap of the copy', () => {
    expect(people).toContain('Look a person up live, only when the answer or the draft needs that person: `get-user`.');
    expect(people).toContain('That is no gap: do not name it as missing.');
  });

  it('the pages of an older copy are not used, and are no fault', () => {
    expect(people).toContain('Its pages can be old. Do not use them, and do not name them as a fault.');
  });
});
